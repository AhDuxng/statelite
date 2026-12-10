package client

import (
	"context"
	"encoding/binary"
	"fmt"
	"sync"

	"github.com/pion/webrtc/v4"

	"github.com/statelite/statelite/server/internal/protocol"
)

// udpEcho plays the browser's part of the UDP probe channel: an unordered data channel without
// retransmission that echoes every probe and remembers which sequence numbers arrived.
type udpEcho struct {
	pc       *webrtc.PeerConnection
	mu       sync.Mutex
	received []int
}

func newUDPEcho() (*udpEcho, string, error) {
	pc, err := webrtc.NewPeerConnection(webrtc.Configuration{})
	if err != nil {
		return nil, "", fmt.Errorf("peer connection: %w", err)
	}
	e := &udpEcho{pc: pc}
	ordered := false
	var retransmits uint16
	dc, err := pc.CreateDataChannel("probe", &webrtc.DataChannelInit{Ordered: &ordered, MaxRetransmits: &retransmits})
	if err != nil {
		pc.Close()
		return nil, "", fmt.Errorf("data channel: %w", err)
	}
	dc.OnMessage(func(msg webrtc.DataChannelMessage) {
		if len(msg.Data) < 4 {
			return
		}
		e.mu.Lock()
		e.received = append(e.received, int(binary.BigEndian.Uint32(msg.Data)))
		e.mu.Unlock()
		_ = dc.Send(msg.Data)
	})
	offer, err := pc.CreateOffer(nil)
	if err != nil {
		pc.Close()
		return nil, "", fmt.Errorf("offer: %w", err)
	}
	gathered := webrtc.GatheringCompletePromise(pc)
	if err := pc.SetLocalDescription(offer); err != nil {
		pc.Close()
		return nil, "", fmt.Errorf("local description: %w", err)
	}
	<-gathered
	return e, pc.LocalDescription().SDP, nil
}

func (e *udpEcho) accept(answer string) error {
	return e.pc.SetRemoteDescription(webrtc.SessionDescription{Type: webrtc.SDPTypeAnswer, SDP: answer})
}

func (e *udpEcho) report() (string, int) {
	e.mu.Lock()
	defer e.mu.Unlock()
	return protocol.EncodeReceived(e.received), len(e.received)
}

func (r *runner) startUDP(ctx context.Context) error {
	if !r.opts.UDP {
		return r.write(ctx, protocol.UDPOffer{Type: "udp_skip"})
	}
	echo, offer, err := newUDPEcho()
	if err != nil {
		return r.write(ctx, protocol.UDPOffer{Type: "udp_skip"})
	}
	r.udp = echo
	return r.write(ctx, protocol.UDPOffer{Type: "udp_offer", Sdp: offer})
}

func (r *runner) closeUDP() {
	if r.udp != nil {
		r.udp.pc.Close()
	}
}
