"""
Playwright Headless Chromium (WebGL SwiftShader/ANGLE) Visual Verification Script
Captures all 7 required battlefield scenarios + measures frame times across High/Medium/Low presets.
Usage: python3 test/visual_verify.py <round_name> [port=8795]
"""
import sys
import os
import time
import json
import subprocess
from playwright.sync_api import sync_playwright

ROUND = sys.argv[1] if len(sys.argv) > 1 else "round1"
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8795
OUT_DIR = os.path.join(os.getcwd(), "screenshots", ROUND)
os.makedirs(OUT_DIR, exist_ok=True)


def make_snapshot(status="playing", stage_label="1페이즈 · 전초전", stage_rem=540,
                  hp_a=3000, max_a=3000, lv_a=0, gold_a=12.5,
                  hp_b=3000, max_b=3000, lv_b=0, gold_b=11.0,
                  lanes_cfg=None, events=None, logs=None, result=None):
    default_lanes = {
        "top": {"total": 265, "frontFrac": 0.5, "a": (0, 0), "b": (0, 0), "towers": [1, 0, 0, 1], "clashing": False, "march": []},
        "mid": {"total": 195, "frontFrac": 0.5, "a": (0, 0), "b": (0, 0), "towers": [1, 0, 0, 1], "clashing": False, "march": []},
        "bot": {"total": 265, "frontFrac": 0.5, "a": (0, 0), "b": (0, 0), "towers": [1, 0, 0, 1], "clashing": False, "march": []},
    }
    if lanes_cfg:
        for k, v in lanes_cfg.items():
            default_lanes[k].update(v)

    lanes = {}
    for lid, cfg in default_lanes.items():
        tot = cfg["total"]
        ff = cfg["frontFrac"]
        tws = []
        fracs = [0.17, 0.36, 0.64, 0.83]
        for idx, lv in enumerate(cfg["towers"]):
            t = "A" if idx < 2 else "B"
            hp = lv * 1500 if lv > 0 else 0
            if cfg.get("lowTowerSlot") == idx and lv > 0:
                hp = int(hp * 0.35)
            tws.append({
                "slot": idx, "team": t, "frac": fracs[idx], "level": lv,
                "hp": hp, "maxHp": lv * 1500, "destroyed": (lv == 0 and cfg.get("destroyedSlot") == idx),
                "shooting": bool(lv > 0 and abs(ff - fracs[idx]) < 0.14 and (cfg["b"][0] > 0 if t == "A" else cfg["a"][0] > 0)),
            })
        lanes[lid] = {
            "id": lid, "total": tot, "front": round(tot * ff, 2), "frontFrac": ff,
            "pool": {"A": {"n": cfg["a"][0], "e": cfg["a"][1]}, "B": {"n": cfg["b"][0], "e": cfg["b"][1]}},
            "marching": cfg.get("march", []),
            "towers": tws,
            "clashing": cfg["clashing"],
            "inCombat": cfg["clashing"] or any(t["shooting"] for t in tws),
        }

    return {
        "status": status,
        "stageIdx": 0,
        "stageId": "phase1",
        "stageLabel": stage_label,
        "stageRemaining": stage_rem,
        "elapsed": 600 - stage_rem,
        "cfg": {"noiseThreshold": 45, "timeScale": 1, "baseMaxHp": 3000},
        "teams": {
            "A": {
                "team": "A", "name": "5반", "baseHp": hp_a, "baseMaxHp": max_a, "baseLevel": lv_a,
                "gold": gold_a, "totalSolved": 148, "players": 12, "noiseLevel": 34, "noiseActive": True,
                "noiseQuietProgress": 0.7, "noiseBonuses": 4,
                "nextUpgrade": {"kind": "build_tower", "lane": "mid", "slot": 1, "cost": 30, "label": "중앙 거점 건설"},
            },
            "B": {
                "team": "B", "name": "6반", "baseHp": hp_b, "baseMaxHp": max_b, "baseLevel": lv_b,
                "gold": gold_b, "totalSolved": 142, "players": 12, "noiseLevel": 39, "noiseActive": True,
                "noiseQuietProgress": 0.4, "noiseBonuses": 3,
                "nextUpgrade": {"kind": "build_tower", "lane": "top", "slot": 2, "cost": 30, "label": "상단 거점 건설"},
            },
        },
        "lanes": lanes,
        "logs": logs or [
            {"id": 1, "t": 12, "text": "⚔️ 전투가 시작되었습니다! (1페이즈 · 전초전)"},
            {"id": 2, "t": 45, "text": "🏰 5반 중앙 거점 건설 완료!"},
            {"id": 3, "t": 78, "text": "🤫 5반 정숙 보너스! 하단으로 지원군 +5"},
        ],
        "events": events or [],
        "result": result,
    }


def main():
    # Serve built dist/ via lightweight Python HTTP server
    srv = subprocess.Popen(
        ["python3", "-m", "http.server", str(PORT), "--directory", "dist"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(1.0)
    console_errors = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                    "--no-sandbox",
                ],
            )
            page = browser.new_page(viewport={"width": 1280, "height": 720})
            page.on("pageerror", lambda e: console_errors.append(f"PAGEERROR: {e}"))
            page.on("console", lambda m: console_errors.append(f"CONSOLE {m.type}: {m.text}") if m.type == "error" else None)

            page.goto(f"http://127.0.0.1:{PORT}/display.html?demo=1&quality=high", wait_until="domcontentloaded")
            page.wait_for_function("() => window.__BATTLE_DEBUG__ && window.__BATTLE_DEBUG__.scene.ready", timeout=60000)
            page.evaluate("() => window.__BATTLE_DEBUG__.pauseLoop()")
            time.sleep(0.3)

            def snap_and_shot(filename, snap_obj, steps=3, dt=0.09):
                page.evaluate("([s, n, d]) => { window.__BATTLE_DEBUG__.injectSnapshot(s); window.__BATTLE_DEBUG__.stepFrames(n, d); }", [snap_obj, steps, dt])
                time.sleep(0.1)
                out_path = os.path.join(OUT_DIR, filename)
                page.screenshot(path=out_path, animations="allow", timeout=90000)
                print(f"Captured {out_path}", flush=True)

            # 1. Lobby
            snap_and_shot("01_lobby.png", make_snapshot(status="lobby", stage_label="전투 대기 중", stage_rem=600))

            # 2. Early battle
            snap_and_shot("02_early_battle.png", make_snapshot(
                lanes_cfg={
                    "top": {"frontFrac": 0.52, "a": (14, 0), "b": (12, 0), "clashing": True, "march": [{"id": 1, "team": "A", "n": 10, "e": 0, "pos": 75, "frac": 0.28}]},
                    "mid": {"frontFrac": 0.48, "a": (18, 1), "b": (16, 0), "clashing": True, "march": [{"id": 2, "team": "B", "n": 12, "e": 0, "pos": 145, "frac": 0.74}]},
                    "bot": {"frontFrac": 0.51, "a": (12, 0), "b": (15, 0), "clashing": True},
                }
            ))

            # 3. Massive 3-lane clash (100+ soldiers)
            snap_and_shot("03_mass_clash.png", make_snapshot(
                stage_label="3페이즈 · 결전 (병력 ×2)", stage_rem=240, lv_a=2, lv_b=2,
                hp_a=4200, max_a=5000, hp_b=3900, max_b=5000, gold_a=24.5,
                lanes_cfg={
                    "top": {"frontFrac": 0.62, "a": (55, 3), "b": (42, 2), "towers": [2, 2, 2, 2], "clashing": True, "march": [{"id": 10, "team": "A", "n": 18, "e": 1, "pos": 95, "frac": 0.36}]},
                    "mid": {"frontFrac": 0.50, "a": (68, 4), "b": (64, 4), "towers": [3, 2, 2, 3], "clashing": True, "march": [{"id": 11, "team": "B", "n": 20, "e": 1, "pos": 150, "frac": 0.77}]},
                    "bot": {"frontFrac": 0.39, "a": (48, 2), "b": (58, 3), "towers": [2, 2, 2, 2], "clashing": True},
                }
            ), steps=10, dt=0.06)

            # 4. Tower build / upgrade / destroy moment
            snap_and_shot("04_tower_action.png", make_snapshot(
                stage_label="2페이즈 · 총력전", stage_rem=310, lv_a=1, lv_b=1,
                lanes_cfg={
                    "top": {"frontFrac": 0.61, "a": (45, 2), "b": (18, 0), "towers": [2, 2, 0, 2], "destroyedSlot": 2, "clashing": True},
                    "mid": {"frontFrac": 0.45, "a": (32, 1), "b": (36, 2), "towers": [2, 2, 2, 2], "clashing": True},
                    "bot": {"frontFrac": 0.55, "a": (28, 1), "b": (24, 1), "towers": [2, 1, 1, 2], "clashing": True},
                },
                events=[
                    {"id": 901, "type": "tower_destroy", "team": "B", "lane": "top", "slot": 2},
                    {"id": 902, "type": "tower_upgrade", "team": "A", "lane": "mid", "slot": 1, "level": 2},
                    {"id": 903, "type": "tower_build", "team": "A", "lane": "bot", "slot": 1, "level": 1},
                ],
                logs=[
                    {"id": 10, "t": 290, "text": "💥 6반 상단 방어 거점이 파괴되었습니다!"},
                    {"id": 11, "t": 291, "text": "⬆️ 5반 중앙 거점 Lv2 강화 완료!"},
                    {"id": 12, "t": 291, "text": "🏰 5반 하단 거점 건설 완료!"},
                ]
            ), steps=5, dt=0.07)

            # 5. Citadel HP crisis
            snap_and_shot("05_base_crisis.png", make_snapshot(
                stage_label="3페이즈 · 결전 (병력 ×2)", stage_rem=85, lv_a=3, lv_b=1,
                hp_a=4900, max_a=6000, hp_b=420, max_b=4000, gold_a=28.0,
                lanes_cfg={
                    "top": {"frontFrac": 0.88, "a": (72, 4), "b": (14, 0), "towers": [3, 2, 0, 0], "clashing": True},
                    "mid": {"frontFrac": 0.91, "a": (85, 5), "b": (12, 1), "towers": [3, 3, 0, 0], "clashing": True},
                    "bot": {"frontFrac": 0.76, "a": (44, 2), "b": (28, 1), "towers": [2, 2, 0, 1], "clashing": True},
                },
                logs=[
                    {"id": 20, "t": 510, "text": "🔥 5반 중앙 공격로 돌파 임박! 6반 성채 피격 중!"},
                    {"id": 21, "t": 512, "text": "👑 5반 성채 Lv3 강화!"},
                ]
            ), steps=8, dt=0.08)

            # 6. Plan timeout
            snap_and_shot("06_plan_timeout.png", make_snapshot(
                status="plan", stage_label="1차 작전타임", stage_rem=74, lv_a=1, lv_b=1, gold_a=22.5,
                lanes_cfg={
                    "top": {"frontFrac": 0.54, "a": (20, 1), "b": (18, 1), "towers": [2, 1, 1, 2]},
                    "mid": {"frontFrac": 0.46, "a": (22, 1), "b": (24, 1), "towers": [2, 1, 1, 2]},
                    "bot": {"frontFrac": 0.51, "a": (15, 0), "b": (14, 0), "towers": [1, 1, 1, 1]},
                }
            ), steps=4, dt=0.05)

            # 7. Match end (Victory fireworks + Defeat collapse)
            snap_and_shot("07_match_end.png", make_snapshot(
                status="ended", stage_label="경기 종료", stage_rem=0, lv_a=3, lv_b=1,
                hp_a=4850, max_a=6000, hp_b=0, max_b=4000,
                lanes_cfg={
                    "top": {"frontFrac": 0.90, "a": (40, 3), "b": (0, 0), "towers": [3, 2, 0, 0]},
                    "mid": {"frontFrac": 0.94, "a": (55, 4), "b": (0, 0), "towers": [3, 3, 0, 0]},
                    "bot": {"frontFrac": 0.80, "a": (35, 2), "b": (0, 0), "towers": [2, 2, 0, 0]},
                },
                events=[{"id": 999, "type": "match_end", "winner": "A", "winReason": "성채 함락"}],
                result={
                    "winner": "A", "winReason": "성채 함락", "durationSec": 1720,
                    "ratioA": 80.8, "ratioB": 0.0, "territoryA": 88.0, "territoryB": 12.0,
                    "solvedA": 412, "solvedB": 355,
                    "mvp": {
                        "A": [
                            {"name": "김민준", "solved": 48, "maxStreak": 11, "soldiers": 640, "gold": 28.5},
                            {"name": "이서윤", "solved": 44, "maxStreak": 9, "soldiers": 590, "gold": 25.0},
                            {"name": "박지호", "solved": 39, "maxStreak": 8, "soldiers": 520, "gold": 22.5},
                        ],
                        "B": [
                            {"name": "최하은", "solved": 45, "maxStreak": 10, "soldiers": 610, "gold": 26.0},
                            {"name": "정우진", "solved": 38, "maxStreak": 7, "soldiers": 490, "gold": 21.0},
                            {"name": "강수아", "solved": 35, "maxStreak": 6, "soldiers": 440, "gold": 19.5},
                        ],
                    },
                }
            ), steps=10, dt=0.08)

            # Performance benchmark across presets under mass clash
            perf = {}
            mass_snap = make_snapshot(
                lanes_cfg={
                    "top": {"frontFrac": 0.55, "a": (50, 3), "b": (45, 2), "towers": [2, 2, 2, 2], "clashing": True},
                    "mid": {"frontFrac": 0.50, "a": (60, 3), "b": (55, 3), "towers": [3, 2, 2, 3], "clashing": True},
                    "bot": {"frontFrac": 0.45, "a": (45, 2), "b": (50, 2), "towers": [2, 2, 2, 2], "clashing": True},
                }
            )
            page.evaluate("(s) => window.__BATTLE_DEBUG__.injectSnapshot(s)", mass_snap)
            for q in ["high", "medium", "low"]:
                page.evaluate("(q) => { window.__BATTLE_DEBUG__.setQuality(q); window.__BATTLE_DEBUG__.stepFrames(6, 0.05); }", q)
                perf[q] = page.evaluate("() => window.__BATTLE_DEBUG__.getPerf()")

            print("\n=== PERFORMANCE (Headless SwiftShader Software WebGL) ===")
            print(json.dumps(perf, indent=2))

            # Record animated battle preview GIF (18 frames @ 5fps = ~3.6s loop, or 25 frames = 5s)
            if os.environ.get("MAKE_GIF") == "1":
                page.evaluate("(q) => window.__BATTLE_DEBUG__.setQuality(q)", "medium")
                frames_dir = os.path.join(OUT_DIR, "gif_frames")
                os.makedirs(frames_dir, exist_ok=True)
                frame_paths = []
                for idx in range(20):
                    ff_top = 0.50 + 0.012 * idx
                    ff_mid = 0.48 + 0.008 * idx
                    ff_bot = 0.45 - 0.006 * idx
                    ev = [{"id": 700 + idx, "type": "tower_upgrade", "team": "A", "lane": "mid", "slot": 1, "level": 2}] if idx == 8 else []
                    s = make_snapshot(
                        stage_label="3페이즈 · 결전 (병력 ×2)", stage_rem=240 - idx, lv_a=2, lv_b=2,
                        hp_a=4200, max_a=5000, hp_b=3800 - idx * 15, max_b=5000, gold_a=18 + idx * 0.5,
                        lanes_cfg={
                            "top": {"frontFrac": ff_top, "a": (52, 3), "b": (40, 2), "towers": [2, 2, 2, 2], "clashing": True},
                            "mid": {"frontFrac": ff_mid, "a": (66, 4), "b": (60, 3), "towers": [3, 2, 2, 3], "clashing": True},
                            "bot": {"frontFrac": ff_bot, "a": (45, 2), "b": (55, 3), "towers": [2, 2, 2, 2], "clashing": True},
                        },
                        events=ev,
                    )
                    page.evaluate("([sn]) => { window.__BATTLE_DEBUG__.injectSnapshot(sn); window.__BATTLE_DEBUG__.stepFrames(2, 0.12); }", [s])
                    fp = os.path.join(frames_dir, f"f_{idx:02d}.png")
                    page.screenshot(path=fp, animations="allow", timeout=60000)
                    frame_paths.append(fp)
                try:
                    from PIL import Image
                    imgs = [Image.open(fp).resize((800, 450)) for fp in frame_paths]
                    gif_out = os.path.join(OUT_DIR, "battle_preview.gif")
                    imgs[0].save(gif_out, save_all=True, append_images=imgs[1:], duration=240, loop=0, optimize=True)
                    print(f"Saved animated GIF: {gif_out}", flush=True)
                except Exception as ge:
                    print(f"GIF assembly skipped: {ge}", flush=True)

            if console_errors:
                print("\n=== CONSOLE ERRORS ===")
                for e in console_errors[:15]:
                    print(" ", e)
            else:
                print("\n✅ Zero console/page errors!")

            browser.close()
    finally:
        srv.terminate()


if __name__ == "__main__":
    main()
