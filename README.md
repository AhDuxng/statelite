# Statelite

Statelite là trang đo chất lượng mạng Starlink tại Việt Nam: tốc độ, độ trễ, mất gói, và bản đồ, báo cáo, biểu đồ dựng từ kết quả đo của người dùng.

Trang đang chạy: <https://statelite.duxng.io.vn>

*Statelite is a Starlink-only speed test for Vietnam. Speed and latency are measured by the server, not reported by the browser. The site is available in Vietnamese and English.*

Statelite không liên kết với SpaceX hay Starlink.

## Tính năng

| Trang | Nội dung |
|---|---|
| Đo tốc độ | Tải xuống, tải lên, độ trễ lúc rảnh và lúc tải, jitter, mất gói theo từng chiều. Có thể đo thêm duyệt web và xem video. |
| Kết quả | Mỗi lần đo có một liên kết chia sẻ, kèm biểu đồ theo thời gian, lý do tốc độ tải xuống bị giới hạn, đánh giá cho xem video, chơi game, gọi video và hạng bufferbloat. |
| Dashboard | Tổng hợp mới nhất, theo dõi trực tiếp các lần mạng gián đoạn, vệ tinh đang ở trên bầu trời. |
| Biểu đồ | Phân bố và thay đổi theo thời gian của chính bạn, của một tỉnh hoặc của một quốc gia. |
| Bản đồ | Điểm đo và số liệu theo tỉnh, theo quốc gia. |
| Báo cáo | Bảng số liệu theo tỉnh, đặt cạnh số liệu Starlink tự công bố. |
| Mạng lưới | Các dải IP Starlink công bố cho Việt Nam và thay đổi theo ngày. |
| Bình luận | Chia sẻ kết quả đo kèm nhận xét. Cần đăng nhập Google để viết, không cần để đọc. |

Chỉ kết nối Starlink mới đo được. Máy chủ nhận biết bằng danh sách IP do Starlink công bố.

## Một lần đo diễn ra thế nào

Mọi con số tốc độ và độ trễ đều do máy chủ đo (node) ghi lại, không lấy số do trình duyệt tự báo.

1. API kiểm tra IP có thuộc Starlink không, rồi cấp một mã phiên dùng một lần, hết hạn sau 120 giây.
2. **Lúc rảnh, 6 giây:** node gửi 60 gói thăm dò qua WebSocket để đo độ trễ nền.
3. **Tải xuống, 15 giây:** 8 kết nối song song. Node vẫn đo độ trễ mỗi 100 ms và đọc bộ đếm TCP của nhân Linux.
4. **Tải lên, 15 giây:** 16 kết nối song song, cũng đo độ trễ cùng lúc.
5. Trong cả ba bước trên, node gửi gói UDP qua WebRTC mỗi 5 ms để đo mất gói và biến thiên độ trễ.
6. Node lưu dữ liệu thô xuống đĩa rồi gửi về máy chủ trung tâm. Worker tính kết quả từ dữ liệu thô đó, nên khi đổi công thức có thể tính lại các lần đo cũ.

Mỗi pha tải dài 15 giây vì Starlink phân bổ lại vệ tinh theo chu kỳ 15 giây, nên pha nào cũng chứa đúng một lần phân bổ lại. Các tham số nằm trong [config/measurement-params.yaml](config/measurement-params.yaml).

Khi thống kê theo tỉnh hoặc quốc gia, mỗi thiết bị được rút về một giá trị trung vị trước, để người đo nhiều lần không lấn át người đo một lần.

## Kiến trúc

```
Trình duyệt ---- HTTPS ----> web (Next.js)
     |    \----- HTTPS ----> api (Go) ------> PostgreSQL + PostGIS
     |                        ^                    ^
     |                        | dữ liệu thô        |
     \-- WebSocket, UDP --> node (Go)          worker (Go)
                                               tính kết quả, tổng hợp
```

Node tự xử lý TLS và chỉ dùng HTTP/1.1. Không đặt reverse proxy hay CDN trước node, vì khi đó số đo sẽ là của đường tới proxy.

| Thư mục | Nội dung |
|---|---|
| [apps/web](apps/web) | Giao diện Next.js, React, Tailwind; hai ngôn ngữ ở `messages/` |
| [packages/engine](packages/engine) | Phần đo chạy trong trình duyệt |
| [packages/api-client](packages/api-client) | Kiểu TypeScript sinh từ OpenAPI |
| [api/openapi.yaml](api/openapi.yaml) | Định nghĩa API |
| [server](server) | Mã Go: `api`, `worker`, `node` và công cụ dòng lệnh `stlctl`; migration ở `db/migrations` |
| [config](config) | Tham số đo, ngưỡng đánh giá kèm nguồn, danh sách IP Starlink |
| [data](data) | Ranh giới quốc gia, tỉnh; script dựng nền bản đồ và file mẫu |
| [deploy](deploy) | Docker Compose cho máy phát triển và máy chủ |
| [tools](tools) | Kiểm tra độ chính xác trên mạng giả lập, script dữ liệu |

## Chạy trên máy của bạn

Cần có Docker, Go 1.26, Node.js 24 trở lên và pnpm 12.

Cài thư viện, tạo khoá, tạo file mẫu và cơ sở dữ liệu:

```bash
git clone https://github.com/AhDuxng/statelite.git
cd statelite
pnpm install
go -C server run ./cmd/stlctl keys gen > deploy/dev/.env
make media
make migrate
```

Nhập ranh giới, danh sách IP mẫu, đăng ký node rồi khởi động:

```bash
stlctl() { docker compose -f deploy/dev/docker-compose.yml run --rm -T --entrypoint stlctl api "$@"; }
stlctl geo import-countries /opt/statelite/geo/ne_10m_admin_0_countries_vnm.geojson
stlctl province import /opt/statelite/geo/vn-34.geojson
stlctl geofeed import --feed /opt/statelite/testdata/geofeed/feed.csv --pops /opt/statelite/testdata/geofeed/pops.csv
stlctl node add --id dev1 --name Dev --host localhost:18443 | grep NODE_API_KEY >> deploy/dev/.env
make dev
```

Chờ khoảng 30 giây để node báo sẵn sàng, rồi đo thử từ dòng lệnh:

```bash
go -C server run ./cmd/stlctl run --api http://localhost:18080 --origin http://localhost:3000 --insecure
```

Mở giao diện web:

```bash
DEV_API_URL=http://localhost:18080 \
DEV_DATA_URL=http://localhost:18090 \
DEV_BASEMAP_URL=http://localhost:18091 \
NODE_ORIGINS=https://localhost:18443 \
pnpm --filter web dev
```

Vào <http://localhost:3000>. Trước lần đo đầu tiên bằng trình duyệt, mở <https://localhost:18443/healthz> một lần để chấp nhận chứng chỉ tự ký của node.

Vài điểm cần biết:

- Bước nhập quốc gia in cảnh báo về tỉnh 48 và 56. Đó là bình thường, vì ranh giới tỉnh được nhập ngay sau đó.
- Lần đo trên máy phát triển mang nhãn `test` và không vào bản đồ hay thống kê.
- Node phát triển không bật thăm dò UDP, nên kết quả không có mất gói.
- Nền bản đồ là phần tuỳ chọn: chạy `data/basemap/build.sh` (cần công cụ `pmtiles`, dung lượng khoảng 700 MB).
- Tắt bằng `docker compose -f deploy/dev/docker-compose.yml down`; thêm `-v` nếu muốn xoá cả dữ liệu.

## Lệnh thường dùng

| Lệnh | Việc |
|---|---|
| `make test` | Chạy toàn bộ test |
| `make lint` | `go vet`, `gofmt`, ESLint, kiểm tra kiểu TypeScript |
| `make gen` | Sinh lại kiểu TypeScript sau khi sửa `api/openapi.yaml` |
| `make images TAG=...` | Dựng bốn image `api`, `worker`, `node`, `web` cho linux/amd64 |
| `make netem-test` | So số đo với `iperf3` và `ping` trên mạng giả lập (cần Linux và quyền root) |

## Triển khai

[deploy/single-host](deploy/single-host) chạy mọi thứ trên một máy chủ Linux đã có Docker, nginx và certbot:

1. Dựng image bằng `make images TAG=...` rồi nạp lên máy chủ bằng `docker save` và `docker load`.
2. Chép lên máy chủ thư mục `deploy/`, file mẫu (`data/media/out` vào `/var/lib/stl-node/media`) và nền bản đồ (`data/basemap/out` vào `BASEMAP_HOST_DIR`).
3. Tạo `.env` và `node.env` từ hai file `.example` và điền giá trị thật. Để `NODE_TLS_MODE=self` cho tới khi có chứng chỉ.
4. Khởi động Postgres, chạy migration, nhập ranh giới và đăng ký node bằng `stlctl` như ở phần trên, với file compose trong `deploy/single-host`. Không cần nhập danh sách IP mẫu vì worker tự tải danh sách thật.
5. Chạy `sudo ./install.sh`, rồi `sudo ./enable-tls.sh` khi tên miền đã trỏ về máy chủ.

Tường lửa cần mở 80/tcp, 443/tcp, 8443/tcp và 8443/udp. Muốn tách node ra máy riêng thì dùng [deploy/central](deploy/central) và [deploy/node](deploy/node).

Không commit `.env`, `node.env` hay khoá ký.

## Quyền riêng tư

- Đo không cần tài khoản. Địa chỉ IP đầy đủ không được lưu vào cơ sở dữ liệu.
- Nếu người đo cho phép vị trí, điểm đo sẽ hiện công khai trên bản đồ.
- Khi đăng nhập Google, Statelite chỉ nhận email và mã tài khoản.

Chi tiết ở [trang Quyền riêng tư](https://statelite.duxng.io.vn/vi/privacy).

## Nguồn dữ liệu

- Dải IP và số liệu công bố: Starlink
- Quỹ đạo vệ tinh: [CelesTrak](https://celestrak.org)
- Nền bản đồ: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, bản dựng của [Protomaps](https://protomaps.com)
- Ranh giới quốc gia: [Natural Earth](https://www.naturalearthdata.com), bản quan điểm Việt Nam
- Ranh giới 34 tỉnh: [vietnamese-provinces-database](https://github.com/ThangLeQuoc/vietnamese-provinces-database) (giấy phép MIT)

## Liên hệ

Báo lỗi hoặc góp ý ở [GitHub Issues](https://github.com/AhDuxng/statelite/issues), hoặc liên hệ [Applied AI Lab, Đại học Phenikaa](https://a2i.phenikaa-uni.edu.vn/vi).
