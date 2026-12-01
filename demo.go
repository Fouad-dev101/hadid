package main

import (
	"fmt"
	"math/rand"
	"time"
)

type demoEx struct {
	name             string
	base, step, reps int // base/step in tenths of kg; step applies every 3 weeks
	sets             int
	warm             bool
	grp              int
}

// seedDemo fills the (separate, freshly created) demo database with ten weeks of
// believable training: the split, basketball Tue-Fri evenings, a Sunday run,
// daily check-ins, supersets, drop sets and some PRs along the way.
func seedDemo() error {
	rng := rand.New(rand.NewSource(7))
	rows, err := q(`SELECT id, name FROM exercises`)
	if err != nil {
		return err
	}
	ids := map[string]int64{}
	for _, r := range rows {
		ids[r["name"].(string)] = toInt64(r["id"])
	}

	plans := map[int][]demoEx{
		0: {{"Flat barbell bench press", 550, 25, 8, 3, true, 0}, {"Incline dumbbell press", 225, 25, 8, 3, false, 0},
			{"Barbell row", 450, 50, 10, 3, false, 0}, {"Pull-ups", 0, 0, 7, 3, false, 0}, {"Face pulls", 40, 5, 15, 3, false, 0}},
		1: {{"Smith squat", 600, 50, 8, 3, true, 0}, {"Deadlift", 1300, 100, 5, 3, true, 0}},
		2: {{"Seated dumbbell shoulder press", 200, 25, 8, 4, false, 0}, {"Lateral raise (dumbbell)", 100, 10, 12, 3, false, 0},
			{"Hammer curls", 125, 25, 10, 3, false, 1}, {"Tricep pushdown", 500, 50, 12, 3, false, 1},
			{"EZ-bar curls", 150, 25, 10, 3, false, 0}, {"Overhead EZ-bar extension", 100, 25, 12, 3, false, 0}},
		4: {{"Flat barbell bench press", 550, 25, 8, 3, true, 0}, {"Incline smith press", 300, 50, 8, 3, false, 0},
			{"Seated dumbbell shoulder press", 200, 25, 8, 3, false, 0}, {"Lateral raise (cable)", 80, 10, 12, 3, false, 0},
			{"Tricep pushdown", 500, 50, 12, 3, false, 0}},
		5: {{"Barbell row", 450, 50, 10, 3, false, 0}, {"Pull-ups", 0, 0, 7, 3, false, 0}, {"Face pulls", 40, 5, 15, 3, false, 0},
			{"Hammer curls", 125, 25, 10, 3, false, 0}, {"EZ-bar curls", 150, 25, 10, 3, false, 0}},
	}
	names := map[int]string{0: "Chest & Back", 1: "Legs", 2: "Shoulders & Arms", 4: "Push", 5: "Pull"}

	const span = 76
	today := time.Now()
	for i := span; i >= 1; i-- {
		d := today.AddDate(0, 0, -i)
		day := d.Format("2006-01-02")
		dow := (int(d.Weekday()) + 6) % 7
		wk := (span - i) / 7

		// daily check-in
		cre := 1
		if rng.Intn(10) == 0 {
			cre = 0
		}
		if _, err := db.Exec(`INSERT OR REPLACE INTO checkins(day,creatine,protein,bw10,arm_mm) VALUES(?,?,?,?,?)`,
			day, cre, 118+rng.Intn(50), 770+wk*3+rng.Intn(7)-3, 0); err != nil {
			return err
		}

		if plan, ok := plans[dow]; ok && rng.Intn(12) != 0 {
			in := &ActIn{Day: day, Kind: "lift", Subtype: names[dow], DurationMin: 55 + rng.Intn(25), RPE: 7 + rng.Intn(3)}
			for _, p := range plan {
				w := p.base + (wk/3)*p.step
				reps := p.reps
				if p.name == "Pull-ups" {
					reps = p.reps + wk/4
				}
				ex := ids[p.name]
				if p.warm {
					in.Sets = append(in.Sets, SetIn{ExerciseID: ex, W10: (w * 6 / 10) / 25 * 25, Reps: 10, Kind: "warm"})
				}
				for s := 0; s < p.sets; s++ {
					r := reps - rng.Intn(3)*boolInt(s > 0)
					set := SetIn{ExerciseID: ex, W10: w, Reps: r, Grp: p.grp}
					if rng.Intn(4) == 0 {
						set.RPE10 = 80 + rng.Intn(3)*10
					}
					in.Sets = append(in.Sets, set)
				}
				if p.name == "Incline dumbbell press" || p.name == "Tricep pushdown" && dow == 4 {
					in.Sets = append(in.Sets, SetIn{ExerciseID: ex, W10: w * 7 / 10 / 25 * 25, Reps: 10 + rng.Intn(4), Kind: "drop"})
				}
			}
			if _, err := saveActivity(in); err != nil {
				return err
			}
		} else if dow == 3 || dow == 6 {
			// planned rest days: sometimes explicitly logged
			if rng.Intn(2) == 0 {
				if _, err := saveActivity(&ActIn{Day: day, Kind: "rest", Subtype: "Rest day"}); err != nil {
					return err
				}
			}
		}

		// basketball: practice Tue-Fri evenings, a game on Saturdays now and then
		if dow >= 1 && dow <= 4 && rng.Intn(4) != 0 {
			a := &ActIn{Day: day, Kind: "basketball", Subtype: "practice", DurationMin: 80 + rng.Intn(25), RPE: 6 + rng.Intn(3),
				Explosive: boolInt(rng.Intn(3) == 0), Notes: ""}
			if rng.Intn(5) < 3 {
				a.Review = &ReviewIn{Rating: 2 + rng.Intn(4), Good: pick(rng, demoGood), Mistakes: pick(rng, demoMistakes), Tips: pick(rng, demoTips)}
			}
			if _, err := saveActivity(a); err != nil {
				return err
			}
		}
		if dow == 5 && rng.Intn(3) == 0 {
			a := &ActIn{Day: day, Kind: "basketball", Subtype: "game", DurationMin: 28 + rng.Intn(14), RPE: 8 + rng.Intn(2),
				Explosive: 1, Notes: fmt.Sprintf("Game day, week %d", wk+1)}
			tpa, twoa := 2+rng.Intn(5), 4+rng.Intn(6)
			tpm, twom := tpa*(25+rng.Intn(20))/100, twoa*(40+rng.Intn(20))/100
			fta := 2 + rng.Intn(5)
			ftm := fta * (55 + rng.Intn(30)) / 100
			us := 58 + rng.Intn(25)
			res, them := "W", us-1-rng.Intn(14)
			if rng.Intn(3) == 0 {
				res, them = "L", us+1+rng.Intn(12)
			}
			a.BBall = &BBallIn{Result: res, TeamScore: us, OppScore: them, Opponent: pick(rng, demoOpp), Minutes: a.DurationMin - rng.Intn(6),
				Pts: 2*twom + 3*tpm + ftm, FGM: twom + tpm, FGA: twoa + tpa, TPM: tpm, TPA: tpa, FTM: ftm, FTA: fta,
				OReb: rng.Intn(4), DReb: 2 + rng.Intn(6), Ast: rng.Intn(5), Stl: rng.Intn(3), Blk: rng.Intn(3), Tov: rng.Intn(5), PF: rng.Intn(5)}
			a.Review = &ReviewIn{Rating: 2 + rng.Intn(4), Good: pick(rng, demoGood), Mistakes: pick(rng, demoMistakes), Tips: pick(rng, demoTips)}
			if _, err := saveActivity(a); err != nil {
				return err
			}
		}
		// rehab, mobility and agility twice a week
		if (dow == 0 || dow == 3) && rng.Intn(6) != 0 {
			v := demoMobility[(wk+dow)%len(demoMobility)]
			a := &ActIn{Day: day, Kind: "mobility", Subtype: v.sub, DurationMin: v.min, RPE: v.rpe, Items: v.items}
			if _, err := saveActivity(a); err != nil {
				return err
			}
		}
		// Sunday run
		if dow == 6 && rng.Intn(10) < 6 {
			kinds := []string{"easy", "tempo", "long"}
			sub := kinds[wk%3]
			dist := 4500 + rng.Intn(2000)
			pace := 6.4 - float64(wk)*0.04 // minutes per km, getting a little faster
			if sub == "tempo" {
				pace -= 0.7
			}
			if sub == "long" {
				dist += 3500
				pace += 0.2
			}
			dur := int(float64(dist) / 1000 * pace)
			a := &ActIn{Day: day, Kind: "run", Subtype: sub, DurationMin: dur, RPE: map[string]int{"easy": 5, "tempo": 8, "long": 7}[sub],
				DistM: dist, Felt: 3 + rng.Intn(3)}
			if _, err := saveActivity(a); err != nil {
				return err
			}
		}
	}
	return rebuildAllPRs()
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func pick(rng *rand.Rand, list []string) string { return list[rng.Intn(len(list))] }

var (
	demoGood     = []string{"Shot felt smooth", "Great defensive energy", "Good conditioning", "Finished at the rim"}
	demoMistakes = []string{"Rushed my threes", "Lost my man off the ball", "Too many turnovers in drills", "Forced the drive"}
	demoTips     = []string{"Keep my hands active on defense", "Breathe before every free throw", "Talk more on defense", "Use the off hand more"}
	demoOpp      = []string{"Hilal", "Tetouan", "Nador", "Ajdir"}
	demoMobility = []struct {
		sub      string
		min, rpe int
		items    []ItemIn
	}{
		{"Mobility", 25, 3, []ItemIn{{Name: "Hip 90/90", Sets: 2, Secs: 45}, {Name: "Ankle rocks", Sets: 2, Reps: 15}, {Name: "Thoracic rotations", Sets: 2, Reps: 10}}},
		{"Rehab", 30, 4, []ItemIn{{Name: "Copenhagen plank", Sets: 3, Secs: 25}, {Name: "Glute bridge", Sets: 3, Reps: 12}, {Name: "Band external rotation", Sets: 2, Reps: 15}}},
		{"Agility", 35, 7, []ItemIn{{Name: "Ladder in-out", Sets: 4, Reps: 1, Note: "fast feet"}, {Name: "Cone drill", Sets: 5, Reps: 1}, {Name: "Lateral bounds", Sets: 3, Reps: 8}}},
	}
)
