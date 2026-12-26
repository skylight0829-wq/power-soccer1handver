# powersoccer 한손 마우스버전

마우스나 **한 손가락으로** 하는 전동휠체어축구(파워축구) 게임입니다. 제작: 빵식이

- 친선경기, 월드컵 16개국
- 오른손·왼손 배치를 옵션에서 고릅니다
- 라이브러리도, 설치도, 빌드도 필요 없습니다

키보드로 하는 오리지널 버전과 입체 화면의 3D 버전도 아래에서 바로 할 수 있습니다.

## 바로 해보기

**https://skylight0829-wq.github.io/power-soccer1handver/** 에서 설치 없이 바로 할 수 있습니다. 휴대폰에서도 됩니다.

| 버전 | 바로 하기 | 내려받기 |
|---|---|---|
| 오리지널 (컴퓨터 키보드) | [하기](https://skylight0829-wq.github.io/power-soccer1handver/original/) | [ZIP](https://github.com/skylight0829-wq/power-soccer1handver/releases/latest/download/powersoccer-original.zip) |
| 한손 마우스버전 (마우스 · 휴대폰) | [하기](https://skylight0829-wq.github.io/power-soccer1handver/onehand/) | [ZIP](https://github.com/skylight0829-wq/power-soccer1handver/releases/latest/download/powersoccer-onehand-mouse.zip) |
| 3D (마우스 · 휴대폰) | [하기](https://skylight0829-wq.github.io/power-soccer1handver/3d/) | [ZIP](https://github.com/skylight0829-wq/power-soccer1handver/releases/latest/download/powersoccer-3d.zip) |

## 조작

| 손동작 | 움직임 |
|---|---|
| 누른 채 끌기 | 끈 방향으로 이동 |
| 탭 1번 | 전진슛 |
| 빠르게 탭 2번 | 회전슛. 화면 맨 왼쪽은 오른쪽 회전, 맨 오른쪽은 왼쪽 회전, 가운데는 골문 쪽으로 자동 |

선수는 공을 따라 자동으로 바뀝니다. 옵션의 **플레이 방식**에서 ‘1명 고정 플레이’를 고르면 한 선수로 계속 뜁니다.

## 실행하기

1. 초록색 **Code** 버튼 → **Download ZIP**을 누르고 압축을 풉니다. (또는 `git clone`)
2. 컴퓨터에서 `index.html`을 더블클릭해 브라우저로 엽니다. 마우스로 끌고 눌러도 됩니다.

휴대폰에서는 위의 **바로 해보기** 주소를 여세요.

## 무엇을 고치려면 어디를 보나요

| 고치고 싶은 것 | 파일 |
|---|---|
| 경기장 크기, 공, 속도, 회전킥 딜레이, 난이도, 전술 같은 **숫자** | `rules.js` |
| 나라와 팀 능력치 | `teams.js` |
| 경기 규칙, 반칙, 킥과 충돌 | `game.js` |
| 컴퓨터 선수의 움직임 | `ai.js` |
| 경기장과 선수 그리기 | `court.js`, `render.js` |
| 터치 조작 (탭 간격, 끌기 거리) | `touch.js` |
| 메뉴, 옵션, 경기 진행 | `ui.js` |
| 친선경기, 월드컵 | `cup.js` |
| 시작 인트로 | `intro.js` |
| 게임패드 (지금은 쓰지 않음) | `pad.js` |
| 관중과 꽃가루 | `crowd.js` |
| 효과음과 음악 재생 | `sfx.js`, `music.js` |
| 화면 문구와 모양 | `index.html`, `style.css` |

처음이라면 `rules.js`의 숫자를 바꿔 보는 것이 가장 쉽습니다.
2인용은 보류해 두었습니다. `rules.js`의 `TWO_PLAYERS`를 `true`로 바꾸면 켜집니다.
`lan.js`와 `net.js`는 같은 Wi-Fi 대전용이며, 필요한 서버 프로그램은 이 저장소에 없습니다.

## 배경음악

| 파일 | 쓰임 | 곡 |
|---|---|---|
| `intro.mp3` | 메뉴, 경기 중 세 번째 곡 | 빵식이가 만든 곡 |
| `main1.mp3` | 경기 중 첫 번째 곡 | [Racing Game Menu](https://opengameart.org/content/racing-game-menu) — MintoDog (CC0) |
| `main2.mp3` | 경기 중 두 번째 곡 | [Fever Stadium](https://opengameart.org/node/162191) — MintoDog (CC0) |

## 빠진 파일

다시 나눠 줘도 되는지 확인되지 않은 소리와 그림은 올리지 않았습니다. **없어도 게임은 됩니다.** 같은 이름으로 폴더에 넣으면 저절로 쓰입니다.

| 파일 | 쓰임 | 없으면 |
|---|---|---|
| `sounds.js` | 호루라기, 휠체어 이동, 급정지 녹음 | 킥 소리만 납니다 |
| `emblem-ydp.webp` | 인트로에 나오는 팀 엠블럼 | 그 장면에서 엠블럼이 빠집니다 |

`sounds.js`는 MP3를 base64 글자로 담은 파일입니다. 이름은 `start`, `stop`, `resume`, `half`, `end`, `move`, `brake`를 씁니다.

```js
const SOUND_FILES = { start: '…base64…', stop: '…base64…' };
```

자기 소리를 넣을 때는 나눠 줘도 되는 파일인지 확인해 주세요. 이 파일들은 `.gitignore`에 있어 실수로 올라가지 않습니다.

## 함께 고치기

[CONTRIBUTING.md](CONTRIBUTING.md)를 봐 주세요. 버그나 의견은 **Issues**에 남기면 됩니다.

## 라이선스

코드는 [MIT 라이선스](LICENSE)입니다. 제작자 표시를 남기면 자유롭게 고치고 나눠 쓸 수 있습니다.
그림(`*.webp`)은 MIT 라이선스에 포함되지 않습니다. 이 게임 밖에서 쓰려면 제작자에게 먼저 물어봐 주세요.
