package protocol

import "time"

const (
	Version     = 1
	SpoolFormat = 1
	CalcVersion = 5
)

type Params struct {
	IdleProbeCount   int `json:"idleProbeCount" yaml:"idleProbeCount"`
	ProbeIntervalMs  int `json:"probeIntervalMs" yaml:"probeIntervalMs"`
	ProbeTimeoutMs   int `json:"probeTimeoutMs" yaml:"probeTimeoutMs"`
	DlStreams        int `json:"dlStreams" yaml:"dlStreams"`
	UlStreams        int `json:"ulStreams" yaml:"ulStreams"`
	DlDurationMs     int `json:"dlDurationMs" yaml:"dlDurationMs"`
	UlDurationMs     int `json:"ulDurationMs" yaml:"ulDurationMs"`
	GapMs            int `json:"gapMs" yaml:"gapMs"`
	SteadySkipMs     int `json:"steadySkipMs" yaml:"steadySkipMs"`
	SampleIntervalMs int `json:"sampleIntervalMs" yaml:"sampleIntervalMs"`
	MsgSizeInitial   int `json:"msgSizeInitial" yaml:"msgSizeInitial"`
	MsgSizeMax       int `json:"msgSizeMax" yaml:"msgSizeMax"`
	UlBufferedMax    int `json:"ulBufferedMax" yaml:"ulBufferedMax"`
	ConnectTimeoutMs int `json:"connectTimeoutMs" yaml:"connectTimeoutMs"`
	BrowseRuns       int `json:"browseRuns" yaml:"browseRuns"`
	StreamDurationMs int `json:"streamDurationMs" yaml:"streamDurationMs"`
	UDPIntervalMs    int `json:"udpIntervalMs" yaml:"udpIntervalMs"`
	UDPTimeoutMs     int `json:"udpTimeoutMs" yaml:"udpTimeoutMs"`
	PathRounds       int `json:"pathRounds" yaml:"pathRounds"`
	PathMaxTtl       int `json:"pathMaxTtl" yaml:"pathMaxTtl"`
}

func DefaultParams() Params {
	return Params{
		IdleProbeCount: 60, ProbeIntervalMs: 100, ProbeTimeoutMs: 2000,
		DlStreams: 8, UlStreams: 16, DlDurationMs: 15000, UlDurationMs: 15000,
		GapMs: 1000, SteadySkipMs: 3000, SampleIntervalMs: 100,
		MsgSizeInitial: 8192, MsgSizeMax: 1048576, UlBufferedMax: 4194304,
		ConnectTimeoutMs: 10000, BrowseRuns: 3, StreamDurationMs: 15000,
		UDPIntervalMs: 5, UDPTimeoutMs: 3000, PathRounds: 5, PathMaxTtl: 20,
	}
}

func Ms(v int) time.Duration { return time.Duration(v) * time.Millisecond }

const (
	PhaseIdle     = "idle"
	PhaseDownload = "download"
	PhaseUpload   = "upload"
	PhaseBrowse   = "browse"
	PhaseStream   = "stream"
)

const (
	ModeFull     = "full"
	ModeSpeed    = "speed"
	ModeDownload = "download"
	ModeUpload   = "upload"
	ModeLatency  = "latency"
	ModeBrowse   = "browse"
	ModeStream   = "stream"
)

func PhasesForMode(mode string) []string {
	switch mode {
	case ModeFull:
		return []string{PhaseIdle, PhaseDownload, PhaseUpload, PhaseBrowse, PhaseStream}
	case ModeSpeed:
		return []string{PhaseIdle, PhaseDownload, PhaseUpload}
	case ModeDownload:
		return []string{PhaseDownload}
	case ModeUpload:
		return []string{PhaseUpload}
	case ModeLatency:
		return []string{PhaseIdle}
	case ModeBrowse:
		return []string{PhaseBrowse}
	case ModeStream:
		return []string{PhaseStream}
	}
	return nil
}

func HasLoadOrIdle(mode string) bool {
	for _, phase := range PhasesForMode(mode) {
		if phase == PhaseIdle || phase == PhaseDownload || phase == PhaseUpload {
			return true
		}
	}
	return false
}

func ValidMode(mode string) bool { return PhasesForMode(mode) != nil }

func IsStatsMode(mode string) bool { return mode == ModeFull || mode == ModeSpeed }

const (
	NetStarlinkVN      = "starlink_vn"
	NetStarlinkRoaming = "starlink_roaming"
	NetTest            = "test"
)
