import glob
import json
import os
import sys
import unicodedata

PROVINCES = [
    ("01", "Hà Nội", "Hanoi", "ha_noi"), ("04", "Cao Bằng", "Cao Bang", "cao_bang"),
    ("08", "Tuyên Quang", "Tuyen Quang", "tuyen_quang"), ("11", "Điện Biên", "Dien Bien", "dien_bien"),
    ("12", "Lai Châu", "Lai Chau", "lai_chau"), ("14", "Sơn La", "Son La", "son_la"),
    ("15", "Lào Cai", "Lao Cai", "lao_cai"), ("19", "Thái Nguyên", "Thai Nguyen", "thai_nguyen"),
    ("20", "Lạng Sơn", "Lang Son", "lang_son"), ("22", "Quảng Ninh", "Quang Ninh", "quang_ninh"),
    ("24", "Bắc Ninh", "Bac Ninh", "bac_ninh"), ("25", "Phú Thọ", "Phu Tho", "phu_tho"),
    ("31", "Hải Phòng", "Hai Phong", "hai_phong"), ("33", "Hưng Yên", "Hung Yen", "hung_yen"),
    ("37", "Ninh Bình", "Ninh Binh", "ninh_binh"), ("38", "Thanh Hóa", "Thanh Hoa", "thanh_hoa"),
    ("40", "Nghệ An", "Nghe An", "nghe_an"), ("42", "Hà Tĩnh", "Ha Tinh", "ha_tinh"),
    ("44", "Quảng Trị", "Quang Tri", "quang_tri"), ("46", "Huế", "Hue", "hue"),
    ("48", "Đà Nẵng", "Da Nang", "da_nang"), ("51", "Quảng Ngãi", "Quang Ngai", "quang_ngai"),
    ("52", "Gia Lai", "Gia Lai", "gia_lai"), ("56", "Khánh Hòa", "Khanh Hoa", "khanh_hoa"),
    ("66", "Đắk Lắk", "Dak Lak", "dak_lak"), ("68", "Lâm Đồng", "Lam Dong", "lam_dong"),
    ("75", "Đồng Nai", "Dong Nai", "dong_nai"), ("79", "TP. Hồ Chí Minh", "Ho Chi Minh City", "ho_chi_minh"),
    ("80", "Tây Ninh", "Tay Ninh", "tay_ninh"), ("82", "Đồng Tháp", "Dong Thap", "dong_thap"),
    ("86", "Vĩnh Long", "Vinh Long", "vinh_long"), ("91", "An Giang", "An Giang", "an_giang"),
    ("92", "Cần Thơ", "Can Tho", "can_tho"), ("96", "Cà Mau", "Ca Mau", "ca_mau"),
]

SOURCE = ("ThangLeQuoc/vietnamese-provinces-database (MIT), geojson_11Mar2026, "
          "fetched from sapnhap.bando.com.vn on 2026-03-13")


def ascii_key(text):
    text = text.replace("đ", "d").replace("Đ", "D")
    text = unicodedata.normalize("NFD", text)
    return "".join(c for c in text if unicodedata.category(c) != "Mn").lower()


def folder_key(path):
    name = os.path.basename(path).rsplit(".", 1)[0]
    name = ascii_key(name.split("_", 1)[1])
    for prefix in ("thu_do_", "tinh_"):
        if name.startswith(prefix):
            name = name[len(prefix):]
    return name


def round_coords(value):
    if isinstance(value, list):
        return [round_coords(v) for v in value]
    return round(value, 5)


def main(src_dir, out_path):
    by_key = {p[3]: p for p in PROVINCES}
    features = []
    for path in sorted(glob.glob(os.path.join(src_dir, "*.geojson"))):
        key = folder_key(path)
        code, name_vi, name_en, code_name = by_key.pop(key)
        geom = json.load(open(path, encoding="utf-8"))["features"][0]["geometry"]
        features.append({
            "type": "Feature",
            "properties": {"code": code, "nameVi": name_vi, "nameEn": name_en,
                           "slug": code_name.replace("_", "-"), "source": SOURCE},
            "geometry": {"type": geom["type"], "coordinates": round_coords(geom["coordinates"])},
        })
    if by_key:
        sys.exit("missing provinces: %s" % sorted(by_key))
    features.sort(key=lambda f: f["properties"]["code"])
    with open(out_path, "w", encoding="utf-8") as out:
        json.dump({"type": "FeatureCollection", "features": features}, out, ensure_ascii=False, separators=(",", ":"))
    print("wrote %d provinces to %s" % (len(features), out_path))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
