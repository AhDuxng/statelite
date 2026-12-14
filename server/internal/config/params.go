package config

import (
	"fmt"
	"os"

	"gopkg.in/yaml.v3"

	"github.com/statelite/statelite/server/internal/protocol"
)

func LoadParams(path string) (protocol.Params, error) {
	params := protocol.DefaultParams()
	raw, err := os.ReadFile(path)
	if err != nil {
		return params, fmt.Errorf("read params %s: %w", path, err)
	}
	if err := yaml.Unmarshal(raw, &params); err != nil {
		return params, fmt.Errorf("parse params %s: %w", path, err)
	}
	if params.DlStreams < 1 || params.UlStreams < 1 || params.SampleIntervalMs < 10 || params.ProbeIntervalMs < 10 ||
		params.UDPIntervalMs < 0 || (params.UDPIntervalMs > 0 && params.UDPTimeoutMs < 100) ||
		params.PathRounds < 0 || (params.PathRounds > 0 && (params.PathMaxTtl < 1 || params.PathMaxTtl > 64)) {
		return params, fmt.Errorf("params %s: invalid values", path)
	}
	return params, nil
}
