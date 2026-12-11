import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import { updateFazeShare } from './socialService';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

const CHUNK_SIZE = 16 * 1024; // 16 KB safe across all WebRTC DataChannel implementations
const MAX_BUFFERED = 256 * 1024;
const MAX_STREAM_FILE_BYTES = 180 * 1024 * 1024; // 180 MB safety cap

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 3500): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener('icegatheringstatechange', onChange);
      window.clearTimeout(timer);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onChange);
  });
}

export interface LiveStreamController {
  cancel: () => void;
}

export interface ReceivedStreamResult {
  blobUrl: string;
  fileName: string;
  mimeType: string;
  size: number;
}

/**
 * Sender-side WebRTC DataChannel live streamer.
 * Publishes an SDP offer onto fazeShares/{shareId}, waits for the online recipient's answer,
 * and streams the raw local File chunks peer-to-peer with flow control.
 */
export function startSenderLiveStream(params: {
  shareId: string;
  file: File;
  onProgress: (pct: number) => void;
  onComplete: () => void;
  onError: (message: string) => void;
}): LiveStreamController {
  let closed = false;
  let unsubDoc: (() => void) | null = null;
  let pc: RTCPeerConnection | null = null;
  let connectTimer: number | null = null;
  let disconnectGraceTimer: number | null = null;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (connectTimer !== null) {
      window.clearTimeout(connectTimer);
      connectTimer = null;
    }
    if (disconnectGraceTimer !== null) {
      window.clearTimeout(disconnectGraceTimer);
      disconnectGraceTimer = null;
    }
    if (unsubDoc) {
      unsubDoc();
      unsubDoc = null;
    }
    try {
      pc?.close();
    } catch {
      // Ignore close errors
    }
    pc = null;
  };

  void (async () => {
    try {
      if (typeof RTCPeerConnection === 'undefined') {
        throw new Error('WebRTC peer streaming is not supported in this browser.');
      }
      if (params.file.size > MAX_STREAM_FILE_BYTES) {
        throw new Error('File exceeds the 180 MB live peer-streaming limit.');
      }

      pc = new RTCPeerConnection(RTC_CONFIG);
      const channel = pc.createDataChannel('faze-stream', { ordered: true });
      channel.binaryType = 'arraybuffer';

      const handleFail = (msg: string) => {
        if (closed) return;
        cleanup();
        params.onError(msg);
      };

      connectTimer = window.setTimeout(() => {
        if (!closed && channel.readyState !== 'open') {
          handleFail('Peer connection timed out — verify both users are online and try again.');
        }
      }, 30_000);

      pc.oniceconnectionstatechange = () => {
        if (!pc || closed) return;
        const state = pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          if (disconnectGraceTimer !== null) {
            window.clearTimeout(disconnectGraceTimer);
            disconnectGraceTimer = null;
          }
          return;
        }
        if (state === 'failed') {
          if (channel.readyState !== 'closed') {
            handleFail('Peer connection dropped during live stream.');
          }
        } else if (state === 'disconnected' && disconnectGraceTimer === null) {
          // Allow 5s for transient Wi-Fi/NAT recovery before aborting
          disconnectGraceTimer = window.setTimeout(() => {
            disconnectGraceTimer = null;
            if (pc && !closed && (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed')) {
              handleFail('Peer connection dropped during live stream.');
            }
          }, 5000);
        }
      };

      channel.onopen = () => {
        if (closed) return;
        if (connectTimer !== null) {
          window.clearTimeout(connectTimer);
          connectTimer = null;
        }
        void (async () => {
          try {
            await updateFazeShare(params.shareId, { streamStatus: 'streaming' }).catch(() => {});
            const buffer = await params.file.arrayBuffer();
            const total = buffer.byteLength;
            channel.send(
              JSON.stringify({
                type: 'meta',
                fileName: params.file.name,
                mimeType: params.file.type || 'application/octet-stream',
                size: total,
              })
            );

            let offset = 0;
            let lastReported = -1;
            while (offset < total && !closed) {
              if (channel.readyState !== 'open') {
                throw new Error('Data channel closed before transfer completed.');
              }
              if (channel.bufferedAmount > MAX_BUFFERED) {
                await new Promise<void>((resolve) => {
                  const waitTimer = window.setTimeout(resolve, 60);
                  channel.bufferedAmountLowThreshold = MAX_BUFFERED / 2;
                  channel.onbufferedamountlow = () => {
                    window.clearTimeout(waitTimer);
                    channel.onbufferedamountlow = null;
                    resolve();
                  };
                });
              }
              const slice = buffer.slice(offset, Math.min(offset + CHUNK_SIZE, total));
              channel.send(slice);
              offset += slice.byteLength;
              const pct = total > 0 ? Math.min(99, Math.round((offset / total) * 100)) : 99;
              if (pct !== lastReported) {
                lastReported = pct;
                params.onProgress(pct);
              }
            }

            if (closed) return;
            channel.send(JSON.stringify({ type: 'eof' }));
            params.onProgress(100);
            await updateFazeShare(params.shareId, { streamStatus: 'completed' }).catch(() => {});
            // Give recipient a moment to flush final EOF frame before closing
            window.setTimeout(() => {
              cleanup();
              params.onComplete();
            }, 600);
          } catch (err) {
            handleFail(err instanceof Error ? err.message : 'Live file stream failed.');
          }
        })();
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIceGathering(pc);

      if (closed || !pc.localDescription) return;
      await updateFazeShare(params.shareId, {
        webrtcOffer: JSON.stringify(pc.localDescription),
        streamStatus: 'offering',
      });

      let answerApplied = false;
      unsubDoc = onSnapshot(doc(db, 'fazeShares', params.shareId), (snap) => {
        if (closed || answerApplied || !pc || !snap.exists()) return;
        const data = snap.data();
        const rawAnswer = typeof data.webrtcAnswer === 'string' ? data.webrtcAnswer : '';
        if (!rawAnswer) return;
        answerApplied = true;
        try {
          const parsed = JSON.parse(rawAnswer) as RTCSessionDescriptionInit;
          void pc.setRemoteDescription(new RTCSessionDescription(parsed)).catch((err) => {
            handleFail(err instanceof Error ? err.message : 'Could not apply peer answer.');
          });
        } catch {
          handleFail('Invalid peer answer payload.');
        }
      });
    } catch (err) {
      cleanup();
      params.onError(err instanceof Error ? err.message : 'Could not start live peer stream.');
    }
  })();

  return { cancel: cleanup };
}

/**
 * Recipient-side WebRTC DataChannel receiver.
 * Accepts the sender's SDP offer, publishes the SDP answer onto fazeShares/{shareId},
 * collects binary chunks into a playable Blob URL, and hands it straight to the player/viewer.
 */
export function acceptReceiverLiveStream(params: {
  shareId: string;
  offerJson: string;
  onProgress: (pct: number) => void;
  onReceived: (result: ReceivedStreamResult) => void;
  onError: (message: string) => void;
}): LiveStreamController {
  let closed = false;
  let pc: RTCPeerConnection | null = null;
  let connectTimer: number | null = null;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (connectTimer !== null) {
      window.clearTimeout(connectTimer);
      connectTimer = null;
    }
    try {
      pc?.close();
    } catch {
      // Ignore
    }
    pc = null;
  };

  void (async () => {
    try {
      if (typeof RTCPeerConnection === 'undefined') {
        throw new Error('WebRTC peer streaming is not supported in this browser.');
      }

      const offerDesc = JSON.parse(params.offerJson) as RTCSessionDescriptionInit;
      pc = new RTCPeerConnection(RTC_CONFIG);

      let meta: { fileName: string; mimeType: string; size: number } = {
        fileName: 'streamed-media',
        mimeType: 'application/octet-stream',
        size: 0,
      };
      const chunks: BlobPart[] = [];
      let receivedBytes = 0;
      let lastReported = -1;
      let finished = false;

      const handleFail = (msg: string) => {
        if (closed || finished) return;
        cleanup();
        params.onError(msg);
      };

      connectTimer = window.setTimeout(() => {
        if (!closed && !finished && receivedBytes === 0) {
          handleFail('Could not establish direct peer connection — retry while both users are online.');
        }
      }, 28_000);

      pc.ondatachannel = (ev) => {
        const channel = ev.channel;
        channel.binaryType = 'arraybuffer';
        channel.onmessage = (msgEv) => {
          if (closed || finished) return;
          if (typeof msgEv.data === 'string') {
            try {
              const ctrl = JSON.parse(msgEv.data) as {
                type?: string;
                fileName?: string;
                mimeType?: string;
                size?: number;
              };
              if (ctrl.type === 'meta') {
                meta = {
                  fileName: ctrl.fileName || 'streamed-media',
                  mimeType: ctrl.mimeType || 'application/octet-stream',
                  size: Number(ctrl.size) || 0,
                };
              } else if (ctrl.type === 'eof') {
                finished = true;
                params.onProgress(100);
                const blob = new Blob(chunks, { type: meta.mimeType });
                const blobUrl = URL.createObjectURL(blob);
                cleanup();
                params.onReceived({
                  blobUrl,
                  fileName: meta.fileName,
                  mimeType: meta.mimeType,
                  size: blob.size,
                });
              }
            } catch {
              // Ignore malformed control messages
            }
          } else if (msgEv.data instanceof ArrayBuffer) {
            chunks.push(msgEv.data);
            receivedBytes += msgEv.data.byteLength;
            if (meta.size > 0) {
              const pct = Math.min(99, Math.round((receivedBytes / meta.size) * 100));
              if (pct !== lastReported) {
                lastReported = pct;
                params.onProgress(pct);
              }
            }
          }
        };
      };

      pc.oniceconnectionstatechange = () => {
        if (!pc || closed || finished) return;
        if (pc.iceConnectionState === 'failed') {
          handleFail('Direct peer stream failed (firewall/NAT).');
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(offerDesc));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitForIceGathering(pc);

      if (closed || !pc.localDescription) return;
      await updateFazeShare(params.shareId, {
        webrtcAnswer: JSON.stringify(pc.localDescription),
        streamStatus: 'streaming',
        acknowledged: true,
      });
    } catch (err) {
      cleanup();
      params.onError(err instanceof Error ? err.message : 'Failed to receive live peer stream.');
    }
  })();

  return { cancel: cleanup };
}

/** Plays a soft two-tone studio alert chime when a live drop or peer-online notification arrives. */
export function playNotificationChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playNote = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.07, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };

    playNote(587.33, now, 0.14); // D5
    playNote(880, now + 0.11, 0.22); // A5
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore autoplay-blocked AudioContext
  }
}

/** Sends an OS/browser desktop notification if the user has granted Notification permission. */
export function sendDesktopAlert(title: string, body: string): void {
  try {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;
    new Notification(title, {
      body,
      silent: false,
    });
  } catch {
    // Ignore restricted WebView/iframe Notification errors
  }
}
