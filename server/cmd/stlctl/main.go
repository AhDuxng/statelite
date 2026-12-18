package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"

	"github.com/statelite/statelite/server/internal/jobs"
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/store"
	"github.com/statelite/statelite/server/internal/token"
)

const usage = `stlctl <command>

  migrate up|down
  keys gen
  node add --id ID --name NAME --host HOST [--city C] [--region VN] [--lat X --lon Y] [--max-sessions 2]
  device merge --into ID FROM_ID...   one measuring machine = one device; run aggregate after
  province import FILE.geojson
  geo import-countries FILE.geojson
  geo export-countries OUT.geojson
  geofeed import --feed feed.csv --pops pops.csv
  aggregate
  recompute [--calc-version N]
  status                       nodes, open alerts, reference paths of the last hour
  spool dump FILE.slr [--records]
  run --api https://APP_DOMAIN [--mode speed] [--node ID] [--insecure]
  run --ws wss://NODE --token T --origin ORIGIN [--insecure]
  token mint --node ID [--mode speed] [--params FILE] [--dl-streams N] [--ul-streams N]   (SESSION_SIGNING_KEY)
`

func main() {
	if len(os.Args) < 2 {
		fmt.Fprint(os.Stderr, usage)
		os.Exit(2)
	}
	if err := run(context.Background(), os.Args[1], os.Args[2:]); err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}

func sub(args []string) (string, []string) {
	if len(args) == 0 {
		return "", nil
	}
	return args[0], args[1:]
}

func run(ctx context.Context, cmd string, args []string) error {
	switch cmd {
	case "keys":
		if c, _ := sub(args); c != "gen" {
			return errors.New("usage: keys gen")
		}
		priv, pub, err := token.GenerateKeys()
		if err != nil {
			return err
		}
		fmt.Printf("SESSION_SIGNING_KEY=%s\nSESSION_VERIFY_KEY=%s\n", priv, pub)
		return nil
	case "run":
		return runSession(ctx, args)
	case "token":
		c, rest := sub(args)
		if c != "mint" {
			return errors.New("usage: token mint --node ID ...")
		}
		return mintToken(rest)
	case "spool":
		c, rest := sub(args)
		if c != "dump" || len(rest) < 1 || len(rest) > 2 || (len(rest) == 2 && rest[1] != "--records") {
			return errors.New("usage: spool dump FILE.slr [--records]")
		}
		return spoolDump(rest[0], len(rest) == 2)
	}

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		return errors.New("DATABASE_URL is required")
	}
	pool, err := store.Open(ctx, dsn, 4)
	if err != nil {
		return err
	}
	defer pool.Close()
	st := store.New(pool)

	switch cmd {
	case "migrate":
		dir, _ := sub(args)
		if err := store.Migrate(ctx, pool, dir); err != nil {
			return err
		}
		fmt.Println("migrate", dir, "ok")
		return nil
	case "node":
		c, rest := sub(args)
		if c != "add" {
			return errors.New("usage: node add ...")
		}
		return nodeAdd(ctx, st, rest)
	case "device":
		c, rest := sub(args)
		if c != "merge" || len(rest) < 3 || rest[0] != "--into" {
			return errors.New("usage: device merge --into ID FROM_ID...")
		}
		root, moved, err := st.MergeDevices(ctx, rest[1], rest[2:])
		if err != nil {
			return err
		}
		fmt.Printf("merged %d devices into %s, moved %d sessions\n", len(rest)-2, root, moved)
		return nil
	case "province":
		c, rest := sub(args)
		if c != "import" || len(rest) != 1 {
			return errors.New("usage: province import FILE.geojson")
		}
		return provinceImport(ctx, st, rest[0])
	case "geo":
		c, rest := sub(args)
		switch {
		case c == "import-countries" && len(rest) == 1:
			return countriesImport(ctx, st, rest[0])
		case c == "export-countries" && len(rest) == 1:
			return countriesExport(ctx, st, rest[0])
		}
		return errors.New("usage: geo import-countries FILE | geo export-countries OUT")
	case "geofeed":
		return geofeedImport(ctx, st, args)
	case "aggregate":
		return insertJob(ctx, pool, jobs.AggregateArgs{})
	case "status":
		return status(ctx, st)
	case "recompute":
		fs := flag.NewFlagSet("recompute", flag.ContinueOnError)
		calc := fs.Int("calc-version", protocol.CalcVersion, "recompute sessions whose result is older than this calc version")
		if err := fs.Parse(args); err != nil {
			return err
		}
		ids, err := st.SessionIDsForRecompute(ctx, *calc)
		if err != nil {
			return err
		}
		for _, id := range ids {
			if err := insertJob(ctx, pool, jobs.ComputeResultArgs{SessionID: id}); err != nil {
				return err
			}
		}
		fmt.Printf("queued %d sessions\n", len(ids))
		return nil
	}
	fmt.Fprint(os.Stderr, usage)
	return fmt.Errorf("unknown command %q", cmd)
}
