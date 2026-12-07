"""Reads the Starlink dish's per-second history over its local gRPC-web port (read-only, standard library only).

python3 -I dish_history.py [--host 192.168.100.1] [--out history.json] [--fields]
The dish keeps 15 minutes of 1 Hz samples in ring buffers; `current` counts samples since boot, so the newest sample
sits at index (current - 1) % len. Field numbers follow SpaceX.API.Device (as used by sparky8512/starlink-grpc-tools).
"""
import argparse
import json
import struct
import time
import urllib.request

getHistoryField = 1007
historyResponseField = 2006
historyFields = {1: 'current', 1001: 'popPingDropRate', 1002: 'popPingLatencyMs', 1003: 'downlinkThroughputBps', 1004: 'uplinkThroughputBps'}


def varint(data, pos):
    value = shift = 0
    while True:
        byte = data[pos]
        pos += 1
        value |= (byte & 0x7F) << shift
        if byte < 0x80:
            return value, pos
        shift += 7


def encodeVarint(value):
    out = bytearray()
    while value >= 0x80:
        out.append(value & 0x7F | 0x80)
        value >>= 7
    out.append(value)
    return bytes(out)


def fields(data):
    pos, out = 0, []
    while pos < len(data):
        key, pos = varint(data, pos)
        number, wire = key >> 3, key & 7
        if wire == 0:
            value, pos = varint(data, pos)
        elif wire == 1:
            value, pos = data[pos:pos + 8], pos + 8
        elif wire == 2:
            size, pos = varint(data, pos)
            value, pos = data[pos:pos + size], pos + size
        elif wire == 5:
            value, pos = data[pos:pos + 4], pos + 4
        else:
            raise ValueError(f'wire type {wire}')
        out.append((number, wire, value))
    return out


def call(host, field):
    tag = encodeVarint(field << 3 | 2) + b'\x00'
    body = b'\x00' + struct.pack('>I', len(tag)) + tag
    request = urllib.request.Request(
        f'http://{host}:9201/SpaceX.API.Device.Device/Handle',
        data=body,
        headers={'Content-Type': 'application/grpc-web+proto', 'X-Grpc-Web': '1'},
    )
    raw = urllib.request.urlopen(request, timeout=10).read()
    pos, messages = 0, []
    while pos + 5 <= len(raw):
        flag, size = raw[pos], struct.unpack('>I', raw[pos + 1:pos + 5])[0]
        if flag == 0:
            messages.append(raw[pos + 5:pos + 5 + size])
        pos += 5 + size
    return messages[0]


def history(host):
    fetchedAt = time.time()
    response = call(host, getHistoryField)
    inner = next(value for number, wire, value in fields(response) if number == historyResponseField)
    out = {'fetchedAt': fetchedAt}
    for number, wire, value in fields(inner):
        name = historyFields.get(number)
        if not name:
            continue
        out[name] = value if wire == 0 else list(struct.unpack(f'<{len(value) // 4}f', value))
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--host', default='192.168.100.1')
    parser.add_argument('--out')
    parser.add_argument('--fields', action='store_true', help='list the raw fields of the history response')
    args = parser.parse_args()
    if args.fields:
        response = call(args.host, getHistoryField)
        for number, wire, value in fields(response):
            print('response field', number, 'wire', wire, 'bytes', len(value) if isinstance(value, bytes) else value)
            if number == historyResponseField:
                for n, w, v in fields(value):
                    print('  history field', n, 'wire', w, 'bytes', len(v) if isinstance(v, bytes) else v)
        return
    data = history(args.host)
    if args.out:
        with open(args.out, 'w') as f:
            json.dump(data, f)
    newest = (data['current'] - 1) % len(data['downlinkThroughputBps'])
    print(json.dumps({'current': data['current'], 'samples': len(data['downlinkThroughputBps']),
                      'newestDownlinkMbps': data['downlinkThroughputBps'][newest] / 1e6,
                      'newestUplinkMbps': data['uplinkThroughputBps'][newest] / 1e6,
                      'newestPopPingMs': data['popPingLatencyMs'][newest]}))


if __name__ == '__main__':
    main()
