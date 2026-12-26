package satcatalog

import (
	"bytes"
	"context"
	"encoding/csv"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"time"

	"github.com/statelite/statelite/server/internal/fetch"
)

// MinElevationDeg is the lowest elevation at which a user terminal below 62 degrees north may talk to a satellite
// (FCC 22-91, paragraph 135(l)). The web counts the satellites above it.
const MinElevationDeg = 25

const epochLayout = "2006-01-02T15:04:05.999999"

// Elements holds OMM mean elements column by column, under the names satellite.js reads in json2satrec.
type Elements struct {
	NoradCatID      []int     `json:"NORAD_CAT_ID"`
	Epoch           []string  `json:"EPOCH"`
	MeanMotion      []float64 `json:"MEAN_MOTION"`
	Eccentricity    []float64 `json:"ECCENTRICITY"`
	Inclination     []float64 `json:"INCLINATION"`
	RaOfAscNode     []float64 `json:"RA_OF_ASC_NODE"`
	ArgOfPericenter []float64 `json:"ARG_OF_PERICENTER"`
	MeanAnomaly     []float64 `json:"MEAN_ANOMALY"`
	Bstar           []float64 `json:"BSTAR"`
	MeanMotionDot   []float64 `json:"MEAN_MOTION_DOT"`
	MeanMotionDdot  []float64 `json:"MEAN_MOTION_DDOT"`
}

type Catalog struct {
	FetchedAt       time.Time `json:"fetchedAt"`
	MinElevationDeg float64   `json:"minElevationDeg"`
	Elements        *Elements `json:"elements"`
}

func Fetch(ctx context.Context, client *http.Client, url string) (*Elements, error) {
	res, err := fetch.Get(ctx, client, url, "statelite-satellites/1", time.Time{})
	if err != nil {
		return nil, err
	}
	return Parse(bytes.NewReader(res.Body))
}

// Parse reads an OMM CSV file. One malformed row rejects the whole file, so a changed format or an error page
// never replaces a good catalog.
func Parse(r io.Reader) (*Elements, error) {
	reader := csv.NewReader(r)
	header, err := reader.Read()
	if err != nil {
		return nil, fmt.Errorf("satellite catalog: header: %w", err)
	}
	column := make(map[string]int, len(header))
	for i, name := range header {
		column[name] = i
	}
	e := &Elements{}
	floats := []struct {
		name string
		dst  *[]float64
	}{
		{"MEAN_MOTION", &e.MeanMotion}, {"ECCENTRICITY", &e.Eccentricity}, {"INCLINATION", &e.Inclination},
		{"RA_OF_ASC_NODE", &e.RaOfAscNode}, {"ARG_OF_PERICENTER", &e.ArgOfPericenter}, {"MEAN_ANOMALY", &e.MeanAnomaly},
		{"BSTAR", &e.Bstar}, {"MEAN_MOTION_DOT", &e.MeanMotionDot}, {"MEAN_MOTION_DDOT", &e.MeanMotionDdot},
	}
	required := []string{"NORAD_CAT_ID", "EPOCH"}
	for _, f := range floats {
		required = append(required, f.name)
	}
	for _, name := range required {
		if _, ok := column[name]; !ok {
			return nil, fmt.Errorf("satellite catalog: no %s column", name)
		}
	}
	for line := 2; ; line++ {
		row, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("satellite catalog: line %d: %w", line, err)
		}
		id, err := strconv.Atoi(row[column["NORAD_CAT_ID"]])
		if err != nil {
			return nil, fmt.Errorf("satellite catalog: line %d: NORAD_CAT_ID: %w", line, err)
		}
		epoch := row[column["EPOCH"]]
		if _, err := time.Parse(epochLayout, epoch); err != nil {
			return nil, fmt.Errorf("satellite catalog: line %d: EPOCH: %w", line, err)
		}
		e.NoradCatID = append(e.NoradCatID, id)
		e.Epoch = append(e.Epoch, epoch)
		for _, f := range floats {
			v, err := strconv.ParseFloat(row[column[f.name]], 64)
			if err != nil {
				return nil, fmt.Errorf("satellite catalog: line %d: %s: %w", line, f.name, err)
			}
			*f.dst = append(*f.dst, v)
		}
	}
	if len(e.NoradCatID) == 0 {
		return nil, fmt.Errorf("satellite catalog: no satellites")
	}
	return e, nil
}
