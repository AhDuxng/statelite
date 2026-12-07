//go:build !linux

package tcpinfo

import "net"

func Read(*net.TCPConn) (Info, error) { return Info{}, nil }

func SetCongestion(*net.TCPConn, string) (string, error) { return "unsupported", nil }
