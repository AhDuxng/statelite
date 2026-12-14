package protocol

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"io"

	"github.com/klauspost/compress/zstd"
)

type Header struct {
	Type        string `json:"type"`
	Format      int    `json:"format"`
	Protocol    int    `json:"protocol"`
	Sid         string `json:"sid"`
	Nid         string `json:"nid"`
	NodeVersion string `json:"nodeVersion"`
	CcAlgo      string `json:"ccAlgo"`
	T0Wall      string `json:"t0Wall"`
	Prm         Params `json:"prm"`
	Mode        string `json:"mode"`
	Net         string `json:"net"`
}

type ConnRecord struct {
	Type   string `json:"type"`
	C      int    `json:"c"`
	Role   string `json:"role"`
	Stream int    `json:"stream"`
	TOpen  int64  `json:"tOpen"`
	TClose int64  `json:"tClose"`
	Mss    uint32 `json:"mss"`
	Cc     string `json:"cc"`
}

type TCPRecord struct {
	Type            string  `json:"type"`
	C               int     `json:"c"`
	T               int64   `json:"t"`
	AppBytes        int64   `json:"appBytes"`
	BytesAcked      uint64  `json:"bytesAcked"`
	BytesReceived   uint64  `json:"bytesReceived"`
	SegsOut         uint32  `json:"segsOut"`
	TotalRetrans    uint32  `json:"totalRetrans"`
	RttUs           uint32  `json:"rttUs"`
	RttvarUs        uint32  `json:"rttvarUs"`
	MinRttUs        uint32  `json:"minRttUs"`
	SndCwnd         uint32  `json:"sndCwnd"`
	BytesSent       *uint64 `json:"bytesSent"`
	BytesRetrans    *uint64 `json:"bytesRetrans"`
	DeliveryRate    uint64  `json:"deliveryRate"`
	BusyUs          uint64  `json:"busyUs"`
	RwndLimitedUs   uint64  `json:"rwndLimitedUs"`
	SndbufLimitedUs uint64  `json:"sndbufLimitedUs"`
}

type ProbeRecord struct {
	Type  string `json:"type"`
	Seq   int    `json:"seq"`
	Phase string `json:"phase"`
	TSent int64  `json:"tSent"`
	TRecv *int64 `json:"tRecv"`
}

type UDPProbeRecord struct {
	Type     string `json:"type"`
	Seq      int    `json:"seq"`
	Phase    string `json:"phase"`
	TSent    int64  `json:"tSent"`
	TRecv    *int64 `json:"tRecv"`
	Buffered uint64 `json:"buffered"`
}

type UDPStatusRecord struct {
	Type   string `json:"type"`
	Status string `json:"status"`
	T      int64  `json:"t"`
}

type UDPReportRecord struct {
	Type     string `json:"type"`
	T        int64  `json:"t"`
	Received string `json:"received"`
}

type HopRecord struct {
	Type     string `json:"type"`
	TTL      int    `json:"ttl"`
	Round    int    `json:"round"`
	TSent    int64  `json:"tSent"`
	TRecv    *int64 `json:"tRecv"`
	Reply    string `json:"reply"`
	Starlink bool   `json:"starlink"`
}

type PathStatusRecord struct {
	Type   string `json:"type"`
	Status string `json:"status"`
	T      int64  `json:"t"`
}

type PhaseRecord struct {
	Type   string `json:"type"`
	Name   string `json:"name"`
	TStart int64  `json:"tStart"`
	TEnd   int64  `json:"tEnd"`
	Reason string `json:"reason"`
}

type HTTPRecord struct {
	Type   string `json:"type"`
	Path   string `json:"path"`
	TStart int64  `json:"tStart"`
	TEnd   int64  `json:"tEnd"`
	Bytes  int64  `json:"bytes"`
	Status int    `json:"status"`
}

type ClientRecord struct {
	Type    string          `json:"type"`
	Kind    string          `json:"kind"`
	T       int64           `json:"t"`
	Payload json.RawMessage `json:"payload"`
}

type ClientEventRecord struct {
	Type string `json:"type"`
	Name string `json:"name"`
	T    int64  `json:"t"`
}

type EndRecord struct {
	Type   string `json:"type"`
	Reason string `json:"reason"`
	T      int64  `json:"t"`
}

type Spool struct {
	Header       Header
	Conns        []ConnRecord
	TCP          []TCPRecord
	Probes       []ProbeRecord
	UDPProbes    []UDPProbeRecord
	UDPStatus    *UDPStatusRecord
	UDPReport    *UDPReportRecord
	Hops         []HopRecord
	PathStatus   *PathStatusRecord
	Phases       []PhaseRecord
	HTTP         []HTTPRecord
	Client       []ClientRecord
	ClientEvents []ClientEventRecord
	End          *EndRecord
}

func EncodeSpool(w io.Writer, records []any) error {
	enc, err := zstd.NewWriter(w, zstd.WithEncoderLevel(zstd.SpeedDefault))
	if err != nil {
		return fmt.Errorf("zstd writer: %w", err)
	}
	buffered := bufio.NewWriterSize(enc, 64<<10)
	jsonEnc := json.NewEncoder(buffered)
	for _, record := range records {
		if err := jsonEnc.Encode(record); err != nil {
			enc.Close()
			return fmt.Errorf("encode record: %w", err)
		}
	}
	if err := buffered.Flush(); err != nil {
		enc.Close()
		return fmt.Errorf("flush: %w", err)
	}
	return enc.Close()
}

func DecodeSpool(compressed []byte) (*Spool, error) {
	dec, err := zstd.NewReader(bytes.NewReader(compressed))
	if err != nil {
		return nil, fmt.Errorf("zstd reader: %w", err)
	}
	defer dec.Close()
	return parseLines(dec)
}

func parseLines(r io.Reader) (*Spool, error) {
	scanner := bufio.NewScanner(r)
	scanner.Buffer(make([]byte, 0, 1<<20), 4<<20)
	spool := &Spool{}
	line := 0
	for scanner.Scan() {
		line++
		raw := scanner.Bytes()
		var env Envelope
		if err := json.Unmarshal(raw, &env); err != nil {
			return nil, fmt.Errorf("line %d: %w", line, err)
		}
		if line == 1 && env.Type != "header" {
			return nil, fmt.Errorf("first line is %q, want header", env.Type)
		}
		if err := spool.add(env.Type, raw); err != nil {
			return nil, fmt.Errorf("line %d: %w", line, err)
		}
	}
	if err := scanner.Err(); err != nil {
		return nil, fmt.Errorf("scan: %w", err)
	}
	if line == 0 {
		return nil, fmt.Errorf("empty spool")
	}
	return spool, nil
}

func (s *Spool) add(kind string, raw []byte) error {
	switch kind {
	case "header":
		return json.Unmarshal(raw, &s.Header)
	case "conn":
		return appendRecord(raw, &s.Conns)
	case "tcp":
		return appendRecord(raw, &s.TCP)
	case "probe":
		return appendRecord(raw, &s.Probes)
	case "udp":
		return appendRecord(raw, &s.UDPProbes)
	case "udp_status":
		s.UDPStatus = &UDPStatusRecord{}
		return json.Unmarshal(raw, s.UDPStatus)
	case "udp_report":
		s.UDPReport = &UDPReportRecord{}
		return json.Unmarshal(raw, s.UDPReport)
	case "hop":
		return appendRecord(raw, &s.Hops)
	case "path_status":
		s.PathStatus = &PathStatusRecord{}
		return json.Unmarshal(raw, s.PathStatus)
	case "phase":
		return appendRecord(raw, &s.Phases)
	case "http":
		return appendRecord(raw, &s.HTTP)
	case "client":
		return appendRecord(raw, &s.Client)
	case "client_event":
		return appendRecord(raw, &s.ClientEvents)
	case "end":
		s.End = &EndRecord{}
		return json.Unmarshal(raw, s.End)
	}
	return nil
}

func appendRecord[T any](raw []byte, list *[]T) error {
	var v T
	if err := json.Unmarshal(raw, &v); err != nil {
		return err
	}
	*list = append(*list, v)
	return nil
}
