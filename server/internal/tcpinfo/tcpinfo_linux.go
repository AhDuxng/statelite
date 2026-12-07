//go:build linux

package tcpinfo

import (
	"fmt"
	"net"

	"golang.org/x/sys/unix"
)

// Read must be called on the kernel socket of the client connection itself; a proxy in
// front of the node would make these counters describe the proxy hop instead (CLAUDE.md rule 2).
func Read(conn *net.TCPConn) (Info, error) {
	raw, err := conn.SyscallConn()
	if err != nil {
		return Info{}, fmt.Errorf("syscall conn: %w", err)
	}
	var info *unix.TCPInfo
	var sockErr error
	ctrlErr := raw.Control(func(fd uintptr) {
		info, sockErr = unix.GetsockoptTCPInfo(int(fd), unix.IPPROTO_TCP, unix.TCP_INFO)
	})
	if ctrlErr != nil {
		return Info{}, fmt.Errorf("control: %w", ctrlErr)
	}
	if sockErr != nil {
		return Info{}, fmt.Errorf("getsockopt TCP_INFO: %w", sockErr)
	}
	return Info{
		BytesAcked:      info.Bytes_acked,
		BytesReceived:   info.Bytes_received,
		BytesSent:       info.Bytes_sent,
		BytesRetrans:    info.Bytes_retrans,
		HasBytesSent:    true,
		SegsOut:         info.Segs_out,
		TotalRetrans:    info.Total_retrans,
		RttUs:           info.Rtt,
		RttvarUs:        info.Rttvar,
		MinRttUs:        info.Min_rtt,
		SndCwnd:         info.Snd_cwnd,
		SndMss:          info.Snd_mss,
		DeliveryRate:    info.Delivery_rate,
		BusyUs:          info.Busy_time,
		RwndLimitedUs:   info.Rwnd_limited,
		SndbufLimitedUs: info.Sndbuf_limited,
	}, nil
}

func SetCongestion(conn *net.TCPConn, algo string) (string, error) {
	raw, err := conn.SyscallConn()
	if err != nil {
		return "", fmt.Errorf("syscall conn: %w", err)
	}
	var actual string
	var sockErr error
	ctrlErr := raw.Control(func(fd uintptr) {
		if algo != "" {
			sockErr = unix.SetsockoptString(int(fd), unix.IPPROTO_TCP, unix.TCP_CONGESTION, algo)
		}
		if sockErr == nil {
			actual, sockErr = unix.GetsockoptString(int(fd), unix.IPPROTO_TCP, unix.TCP_CONGESTION)
		}
	})
	if ctrlErr != nil {
		return "", fmt.Errorf("control: %w", ctrlErr)
	}
	if sockErr != nil {
		return "", fmt.Errorf("TCP_CONGESTION %q: %w", algo, sockErr)
	}
	return actual, nil
}
