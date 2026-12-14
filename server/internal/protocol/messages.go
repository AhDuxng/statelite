package protocol

import "encoding/json"

type Envelope struct {
	Type string `json:"type"`
}

type Hello struct {
	Type     string `json:"type"`
	Sid      string `json:"sid"`
	Protocol int    `json:"protocol"`
	Node     string `json:"node"`
	T0Wall   string `json:"t0Wall"`
	Mode     string `json:"mode"`
	Prm      Params `json:"prm"`
}

type Probe struct {
	Type string `json:"type"`
	Seq  int    `json:"seq"`
	T    int64  `json:"t"`
}

type ProbeAck struct {
	Type string `json:"type"`
	Seq  int    `json:"seq"`
}

type UDPOffer struct {
	Type string `json:"type"`
	Sdp  string `json:"sdp"`
}

type UDPAnswer struct {
	Type string `json:"type"`
	Sdp  string `json:"sdp"`
}

type UDPReport struct {
	Type     string `json:"type"`
	Received string `json:"received"`
}

type OpenStreams struct {
	Type    string `json:"type"`
	Phase   string `json:"phase"`
	Dir     string `json:"dir"`
	Streams int    `json:"streams"`
}

type PhaseStart struct {
	Type       string `json:"type"`
	Phase      string `json:"phase"`
	T          int64  `json:"t"`
	DurationMs int    `json:"durationMs"`
}

type PhaseEnd struct {
	Type   string `json:"type"`
	Phase  string `json:"phase"`
	T      int64  `json:"t"`
	Reason string `json:"reason"`
}

type Live struct {
	Type       string   `json:"type"`
	Phase      string   `json:"phase"`
	T          int64    `json:"t"`
	Mbps       float64  `json:"mbps"`
	RttMs      *float64 `json:"rttMs"`
	JitterMs   *float64 `json:"jitterMs"`
	UDPRttMs   *float64 `json:"udpRttMs"`
	UDPLossPct *float64 `json:"udpLossPct"`
}

type ClientMetrics struct {
	Type    string          `json:"type"`
	Kind    string          `json:"kind"`
	Payload json.RawMessage `json:"payload"`
}

type ClientEvent struct {
	Type   string `json:"type"`
	Name   string `json:"name"`
	Detail string `json:"detail,omitempty"`
}

type End struct {
	Type   string `json:"type"`
	Reason string `json:"reason"`
}

type BrowsePayload struct {
	RunsMs  []float64 `json:"runsMs"`
	Objects int       `json:"objects"`
	Bytes   int64     `json:"bytes"`
}

type StreamPayload struct {
	StartupMs     *float64 `json:"startupMs"`
	Stalls        int      `json:"stalls"`
	StallMs       float64  `json:"stallMs"`
	MaxLevel      *string  `json:"maxLevel"`
	LevelSwitches int      `json:"levelSwitches"`
	DroppedFrames int      `json:"droppedFrames"`
	NativeHls     bool     `json:"nativeHls"`
}

type EnvPayload struct {
	Phase               string   `json:"phase"`
	LoopDelayP95Ms      *float64 `json:"loopDelayP95Ms"`
	HardwareConcurrency *int     `json:"hardwareConcurrency"`
}
