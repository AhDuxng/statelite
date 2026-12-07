package tcpinfo

type Info struct {
	BytesAcked      uint64
	BytesReceived   uint64
	BytesSent       uint64
	BytesRetrans    uint64
	HasBytesSent    bool
	SegsOut         uint32
	TotalRetrans    uint32
	RttUs           uint32
	RttvarUs        uint32
	MinRttUs        uint32
	SndCwnd         uint32
	SndMss          uint32
	DeliveryRate    uint64
	BusyUs          uint64
	RwndLimitedUs   uint64
	SndbufLimitedUs uint64
}
