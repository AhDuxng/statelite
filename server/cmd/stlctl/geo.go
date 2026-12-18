package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"strings"

	"github.com/statelite/statelite/server/internal/geofeed"
	"github.com/statelite/statelite/server/internal/jobs"
	"github.com/statelite/statelite/server/internal/store"
)

// Island boxes: Vietnam-viewpoint land inside these envelopes is merged into the province that administers it.
var islandBoxes = []struct {
	province                 string
	west, south, east, north float64
}{
	{"48", 111.0, 15.5, 113.0, 17.5},
	{"56", 111.0, 6.0, 117.0, 12.0},
}

type featureCollection struct {
	Features []struct {
		Properties map[string]any  `json:"properties"`
		Geometry   json.RawMessage `json:"geometry"`
	} `json:"features"`
}

func readFeatures(path string) (*featureCollection, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var fc featureCollection
	if err := json.Unmarshal(b, &fc); err != nil {
		return nil, fmt.Errorf("parse %s: %w", path, err)
	}
	return &fc, nil
}

func prop(p map[string]any, key string) string {
	if v, ok := p[key].(string); ok {
		return strings.TrimSpace(v)
	}
	return ""
}

func provinceImport(ctx context.Context, st *store.Store, path string) error {
	fc, err := readFeatures(path)
	if err != nil {
		return err
	}
	for _, f := range fc.Features {
		p := f.Properties
		if err := st.ImportProvince(ctx, prop(p, "code"), prop(p, "nameVi"), prop(p, "nameEn"), prop(p, "slug"), f.Geometry, prop(p, "source")); err != nil {
			return fmt.Errorf("province %s: %w", prop(p, "code"), err)
		}
	}
	fmt.Printf("imported %d provinces\n", len(fc.Features))
	return mergeIslands(ctx, st)
}

func mergeIslands(ctx context.Context, st *store.Store) error {
	for _, b := range islandBoxes {
		if err := st.MergeIslands(ctx, b.province, b.west, b.south, b.east, b.north); err != nil {
			fmt.Fprintln(os.Stderr, "warning:", err)
			continue
		}
		fmt.Printf("merged island land into province %s\n", b.province)
	}
	return nil
}

func countriesImport(ctx context.Context, st *store.Store, path string) error {
	fc, err := readFeatures(path)
	if err != nil {
		return err
	}
	n := 0
	for _, f := range fc.Features {
		p := f.Properties
		iso2 := prop(p, "ISO_A2")
		if iso2 == "" || iso2 == "-99" {
			iso2 = prop(p, "ISO_A2_EH")
		}
		if len(iso2) != 2 || iso2 == "-9" {
			continue
		}
		nameEn := prop(p, "NAME")
		nameVi := prop(p, "NAME_VI")
		if nameVi == "" {
			nameVi = nameEn
		}
		if err := st.ImportCountry(ctx, iso2, nameVi, nameEn, f.Geometry, "Natural Earth 10m admin 0 (VNM viewpoint)"); err != nil {
			return fmt.Errorf("country %s: %w", iso2, err)
		}
		n++
	}
	fmt.Printf("imported %d countries\n", n)
	return mergeIslands(ctx, st)
}

func countriesExport(ctx context.Context, st *store.Store, out string) error {
	shapes, err := st.CountryShapes(ctx, 0.05, true)
	if err != nil {
		return err
	}
	features := make([]map[string]any, 0, len(shapes))
	for _, c := range shapes {
		features = append(features, map[string]any{
			"type": "Feature", "geometry": c.Geometry,
			"properties": map[string]any{"iso2": c.ISO2, "nameVi": c.NameVi, "nameEn": c.NameEn},
		})
	}
	b, err := json.Marshal(map[string]any{"type": "FeatureCollection", "features": features})
	if err != nil {
		return err
	}
	if err := os.WriteFile(out, b, 0o644); err != nil {
		return err
	}
	fmt.Printf("wrote %d countries to %s (%d KB)\n", len(features), out, len(b)/1024)
	return nil
}

func geofeedImport(ctx context.Context, st *store.Store, args []string) error {
	c, rest := sub(args)
	if c != "import" {
		return errors.New("usage: geofeed import --feed FILE --pops FILE")
	}
	fs := flag.NewFlagSet("geofeed import", flag.ContinueOnError)
	feedPath := fs.String("feed", "", "feed.csv")
	popsPath := fs.String("pops", "", "pops.csv")
	if err := fs.Parse(rest); err != nil {
		return err
	}
	feed, err := os.ReadFile(*feedPath)
	if err != nil {
		return err
	}
	pops, err := os.ReadFile(*popsPath)
	if err != nil {
		return err
	}
	dl := geofeed.NewDownload(feed, pops)
	id, created, err := jobs.SaveGeofeed(ctx, st, dl)
	if err != nil {
		return err
	}
	fmt.Printf("geofeed snapshot %d (new=%v)\n", id, created)
	return nil
}
