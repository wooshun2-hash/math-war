# ⚔️ 반대항 수학전쟁 (Math War)

초등학교 6학년 두 반이 각자 교실에서 태블릿/노트북으로 수학 문제를 풀고, 정답을 맞히면 3D 기사단이 출격해 자동으로 전투하는 **40분 실시간 대항전 웹앱**입니다.

- **권위 서버**: Cloudflare Workers + SQLite Durable Object (`MatchRoom`, 100ms 시뮬레이션 tick, 200ms 스냅샷 브로드캐스트)
- **3D 큰 화면**: Three.js (WebGL2) + CC0 glTF 3D 모델 + 5레이어 PBR 스플랫 지형 + 흐르는 강 셰이더 + 스키닝 애니메이션 기사단 + GPU 파티클 + 포스트프로세싱(Bloom, Vignette, ACES Filmic)
- **3종 화면**: 교사 컨트롤(`/teacher.html`), 교실 큰 화면(`/display.html`), 학생 전장(`/play.html`) + 반별 랭킹(`/ranking.html`)

---

## 1. 로컬 실행

### 필수 요구사항
- Node.js 20+ (권장: Node 22)
- npm

### 설치 및 실행
```bash
npm install
npm run dev
```

실행 후 브라우저에서 접속:
- **메인 랜딩**: `http://localhost:5173/`
- **교사 컨트롤**: `http://localhost:5173/teacher.html`
- **학생 입장**: `http://localhost:5173/play.html`
- **3D 전장 큰 화면 미리보기**: `http://localhost:5173/display.html?demo=1`
  - 품질 수동 지정: `?quality=high | medium | low` (미지정 시 프레임 저하에 따라 자동 하향)

> `npm run dev`는 Vite 개발 서버(`:5173`)와 Cloudflare Wrangler 로컬 서버(`:8787`)를 동시에 띄우며 `/api`와 `/ws`를 자동 프록시합니다.

---

## 2. 빌드 및 Cloudflare Workers 배포

외부 DB나 유료 서비스 없이 Cloudflare Workers + Durable Objects(SQLite) + Workers Assets만으로 단일 배포됩니다.

```bash
# 1. 프론트엔드 빌드 (dist/ 생성, 약 21MB)
npm run build

# 2. Cloudflare 로그인 (최초 1회)
npx wrangler login

# 3. Workers + Durable Object + Assets 한 번에 배포
npx wrangler deploy
```

또는 한 줄로:
```bash
npm run deploy
```

---

## 3. 테스트 및 밸런스 시뮬레이션

```bash
# 1. 봇 20명(10 vs 10) 동실력 풀매치 시뮬레이션 (약 33분 풀 길이 확인)
npm run test:sim

# 2. 실력 비율(1.0 : 0.7~1.0) × 6개 시드 밸런스 스윕
npm run test:sweep

# 2-0. 한국어 문제 템플릿 검사 (템플릿마다 1,500문제를 만들어 답과 조사를 확인)
npm run test:problems
npm run test:grading

# 2-1. 반별 랭킹 점수 계산
npm run test:ranking

# 3. wrangler dev 대상 E2E WebSocket 테스트 (방 생성, 403 키 검증, 학생 8명, 작전타임, 소음 보너스)
npm run test:e2e

# 4. 라이브 시연용 봇 투입 (방 코드 6자리 입력)
node test/bots.js <6자리_방코드> 16
```

---

## 4. 수업 진행 순서 (40분 수업 기준)

### 수업 전 준비 (3분)
1. **담당 교사 PC**에서 `/teacher.html`을 열고 두 반 이름(예: `5반`, `6반`)을 입력한 뒤 **「새 방 만들기」** 클릭.
2. 발급된 **6자리 방 코드**와 3개 접속 링크를 확인합니다.
   - `A반 큰 화면` 링크 → 5반 교실 TV/프로젝터 PC에서 전체화면(F11) 실행
   - `B반 큰 화면` 링크 → 6반 교실 TV/프로젝터 PC에서 전체화면(F11) 실행
   - `학생 입장` 링크 → 두 반 학생 태블릿/노트북에 공유 (또는 방 코드 안내)
3. 각 교실 큰 화면에서 **「마이크 켜고 시작」**을 눌러 정숙 보너스(소음 기준 이하 10초 유지 시 지원군 +5)를 활성화합니다. *(마이크는 소리 크기 0~100만 측정하며 녹음·전송하지 않습니다.)*
4. 학생들이 반과 이름을 입력해 입장하면, 교사 화면에서 양 반 접속 인원을 확인합니다.

### 본 경기 진행 (33분)
1. 교사가 **「⚔️ 전투 시작」** 클릭 → **1페이즈 · 전초전 (10분)** 시작!
   - 학생들은 하/중/상 난이도를 스스로 선택해 문제를 풀고, 상단/중앙/하단 중 원하는 공격로로 기사단을 출격시킵니다.
   - 금화가 쌓이면 빈 거점 건설 → 수리 → 거점 강화 → 성채 강화가 서버에서 자동으로 진행됩니다.
2. **1차 작전타임 (1분 30초)**: 전투가 잠시 멈추며, 큰 화면과 학생 화면에 우리 반 기지 레벨, 공격로별 거점 상태, 다음 자동 업그레이드 진행도가 표시됩니다. 반 친구들과 어느 공격로를 집중 공략할지 작전을 세웁니다.
3. **2페이즈 · 총력전 (10분)** → **2차 작전타임 (1분 30초)**
4. **3페이즈 · 결전 (10분, 병력 & 금화 ×2)**: 대규모 기사단과 황금 정예 기사가 충돌하며 승부가 결정됩니다.
5. 필요 시 교사가 언제든 **일시정지/재개**, **수동 작전타임 호출**, **소음 기준 조절**을 할 수 있습니다.

### 마무리 (4분)
- 큰 화면 결과 창의 **「로그인 후 랭킹 등록하기」**를 누르면 ChubbyEdu 로그인(`auth.chubbyedu.com`)을 거쳐 (이미 로그인했으면 버튼이 「랭킹 등록하기」로 뜨고 바로) `/ranking.html`에서 우리 반 점수를 등록합니다.
  - 점수 = (하×1 + 중×2 + 상×3) ÷ 참여 학생 수 ÷ 경기 시간(분) × 정답률 × 1000 (`ranking/rules.js`). 경기 전체를 실제 진행 시간(일시정지·작전타임 제외)으로 나누므로, 40분 경기는 10분 경기의 4배를 풀어야 점수가 같습니다. 승패와 병력은 넣지 않습니다.
  - 10분 이상 진행하고 우리 반 5명 이상이 문제를 푼 경기만 등록됩니다. 학년별로 순위를 매기고(여러 학년을 섞으면 따로), 어떤 단원으로 했는지 함께 보여 줍니다. 학교·반 이름만 공개합니다.
  - 한 계정이 올린 같은 반은 시즌마다 최고 기록 하나만 보입니다. `3`, `3반`, `6학년 3반`처럼 다르게 적어도 같은 반으로 봅니다 (`sameClass`). 한 계정으로 여러 반을 등록하는 것은 됩니다.
  - 학기마다 시즌을 새로 시작합니다: 시즌 1은 3월 1일~8월 31일, 시즌 2는 9월 1일~다음 해 2월 말(한국 시간)이고 시작한 해로 부릅니다. 등록한 날이 아니라 경기가 끝난 날로 정하며, 지난 시즌도 골라 볼 수 있습니다 (`seasonOf`).
  - ChubbyEdu 관리자(계정 서버의 `ADMIN_EMAILS`)로 로그인하고 `/ranking.html`을 열면 반마다 「삭제」 버튼이 보입니다. 같은 선생님이 그 시즌에 같은 반으로 올린 기록을 모두 지웁니다.
  - 티어는 순위표 안 상위 비율: 챌린저 3% · 마스터 10% · 다이아 25% · 플래티넘 45% · 골드 65% · 실버 85% · 브론즈. 1위는 항상 챌린저입니다 (`TIERS`).
- 성채가 함락되거나 3페이즈가 종료되면 승리 성채 불꽃놀이 & 패배 성채 붕괴 연출과 함께 **반별 MVP 순위**가 표시됩니다.
- 많이 푼 학생과 연속 정답 기록을 함께 칭찬하며 수업을 마무리합니다.

---

## 5. 폴더 구조

```text
math-war/
├── shared/               # 서버·클라이언트 공용 순수 JS 모듈
│   ├── map.js            # 3레인 Catmull-Rom 스플라인, 강, 거점 좌표, 지형 높이
│   ├── problems.js       # 초3~6 수학 문제 템플릿 600개 (40단원 × 하/중/상 5개씩) + 분수/소수 파서
│   ├── problems_extra.js # 위 템플릿 중 단원·난이도마다 두 번째 것
│   ├── problems_more.js  # 위 템플릿 중 단원·난이도마다 세 번째~다섯 번째 것
│   └── game.js           # 권위 시뮬레이션 Game 클래스
├── worker/
│   └── index.js          # Cloudflare Worker REST API + SQLite Durable Object (MatchRoom)
├── ranking/              # 반별 랭킹 (부가 기능, 아래 6번)
├── src/
│   ├── styles/theme.css  # 중세 판타지 공통 디자인 시스템
│   ├── display/          # 큰 화면 3D 전장 (Three.js, PBR 스플랫, 건물, 기사, 파티클, PostFX)
│   ├── teacher/          # 교사 컨트롤 로직
│   └── play/             # 학생 문제 풀이 로직
├── public/assets/        # CC0 glTF 모델(Quaternius, KayKit), Poly Haven 1K PBR 텍스처 & HDRI
├── test/                 # sim.js, sweep.js, e2e.js, bots.js, visual_verify.py
├── CREDITS.md            # CC0 에셋 출처 및 라이선스 목록
├── wrangler.toml         # Cloudflare Workers + SQLite DO 설정
└── vite.config.js        # Vite 멀티페이지 번들 설정
```

---

## 6. 반별 랭킹 (부가 기능)

랭킹 코드는 `ranking/` 폴더와 `ranking.html`에 모여 있고, 게임 코드에는 `[랭킹]` 표시가 붙은 연결 줄만 있습니다. 랭킹이나 로그인 서버가 멈추면 결과 창에 등록 버튼만 안 보이고 경기는 그대로 진행됩니다.

### 떼어내는 방법
1. `ranking/`, `ranking.html`, `test/ranking.js`를 지웁니다.
2. `grep -rnF "[랭킹]" worker src index.html vite.config.js wrangler.toml test package.json`에 나오는 줄을 지웁니다. `wrangler.toml`은 표시 아래 묶음까지, `test/e2e.js`는 `10b` 블록을 지웁니다.
3. `package.json`의 `test:ranking`과 `worker/index.js`의 `/en/` 주소 목록에서 `ranking`을 뺍니다(남겨도 게임에는 영향이 없습니다).
4. **이미 배포한 뒤라면** `wrangler.toml`의 `v2` 묶음은 지우지 말고, 그 아래에 다음을 추가합니다. 배포하면 저장된 랭킹 기록이 모두 삭제됩니다.
   ```toml
   [[migrations]]
   tag = "v3"
   deleted_classes = ["RankingBoard"]
   ```
