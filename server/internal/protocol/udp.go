package protocol

import "encoding/base64"

// The browser reports the UDP probes it received as a bitmap: bit (seq-1) set, least significant
// bit first within each byte, encoded as standard base64.

func EncodeReceived(seqs []int) string {
	var bits []byte
	for _, seq := range seqs {
		if seq < 1 {
			continue
		}
		i := (seq - 1) / 8
		for len(bits) <= i {
			bits = append(bits, 0)
		}
		bits[i] |= 1 << ((seq - 1) % 8)
	}
	return base64.StdEncoding.EncodeToString(bits)
}

func DecodeReceived(encoded string) (func(seq int) bool, bool) {
	bits, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return nil, false
	}
	return func(seq int) bool {
		i := (seq - 1) / 8
		return seq >= 1 && i < len(bits) && bits[i]&(1<<((seq-1)%8)) != 0
	}, true
}
