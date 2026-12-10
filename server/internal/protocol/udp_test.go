package protocol

import "testing"

func TestReceivedBitmapRoundTrip(t *testing.T) {
	encoded := EncodeReceived([]int{1, 3, 8, 9, 17})
	has, ok := DecodeReceived(encoded)
	if !ok {
		t.Fatal("decode failed")
	}
	for seq := 0; seq <= 20; seq++ {
		want := seq == 1 || seq == 3 || seq == 8 || seq == 9 || seq == 17
		if has(seq) != want {
			t.Fatalf("seq %d: got %v", seq, has(seq))
		}
	}
	if encoded != "hQEB" {
		t.Fatalf("encoding %q, the browser engine test expects hQEB", encoded)
	}
}
