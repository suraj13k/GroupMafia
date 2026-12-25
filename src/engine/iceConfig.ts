export function buildWebRtcConfig(forceRelay = false): RTCConfiguration {
  return {
    iceTransportPolicy: forceRelay ? 'relay' : 'all',
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      { urls: 'stun:openrelay.metered.ca:80' },
      // Public OpenRelay TURN servers (UDP 80, UDP 443, TCP 443, TLS 443) for cellular CGNAT & strict Wi-Fi
      {
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turns:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
    ],
  };
}

export function buildPeerJsOptions(forceRelay = false) {
  return {
    debug: 0,
    secure: typeof window !== 'undefined' ? window.location.protocol === 'https:' : true,
    pingInterval: 5000,
    config: buildWebRtcConfig(forceRelay),
  };
}
