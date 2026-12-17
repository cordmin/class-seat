<p align="center">
  <img src="docs/readme/thumbnail.jpg" alt="학급 자리배치 프로그램" width="640">
</p>

<p align="center">
  명단 엑셀 하나만 넣으면<br>
  <b>우리 반 자리를 뽑고, 음악에 맞춰 한 명씩 두근두근 공개해 주는</b> 선생님용 도구예요.
</p>

<p align="center">
  <a href="https://class-seat-bice.vercel.app"><img src="https://img.shields.io/badge/%EB%B0%94%EB%A1%9C_%EC%8B%9C%EC%9E%91%ED%95%98%EA%B8%B0-e8789a?style=for-the-badge" alt="바로 시작하기"></a>
</p>

<p align="center">
  👉 <b><a href="https://class-seat-bice.vercel.app">https://class-seat-bice.vercel.app</a></b><br>
  <sub>설치 없이 크롬·엣지에서 바로 열려요</sub>
</p>

---

## 할 수 있는 일

| 🪑 우리 반 자리 뽑기 | 🎉 두근두근 자리 공개 |
|---|---|
| 책상 수·분단 수와 배열(혼자앉기·짝궁·4인·6인 모둠)을 고르고, 랜덤·번호 순서·남녀 짝궁 같은 방법으로 자리를 뽑아요. 끌어서 자리를 바꾸고, 인쇄하거나 그림으로 저장해요. | START를 누르면 캉캉 음악 박자에 맞춰 학생 이름이 한 명씩 책상에 꽂혀요. 소리는 START 왼쪽 버튼으로 켜고 끌 수 있어요. |
| <img src="docs/readme/screen-arrange.jpg" alt="자리 배치 결과 화면"> | <img src="docs/readme/screen-show.jpg" alt="자리 공개 화면"> |

**고정석 두 가지** · 🔒 책상을 누르면 자물쇠: 모두가 아는 고정석 · 🤫 책상을 오른쪽 클릭해 학생 지정: 선생님만 아는 몰래 고정석

<sub>화면 속 학생 이름은 모두 지어낸 예시예요.</sub>

## 처음 쓰는 법

1. 위 주소로 들어가요.
2. <b>[명단 양식]</b>을 눌러 엑셀 양식을 받고, 번호·이름·성별을 적어요.
3. <b>[불러오기]</b>로 명단을 넣고, 책상 수·분단 수·책상 배열·배치 방법을 골라요.
4. <b>[자리 배치 START]</b>를 누르면 끝! 결과는 <b>[인쇄]</b>나 <b>[저장]</b>으로 남겨요.

> 칠판을 누르면 칠판 글씨를 바꿀 수 있고, <b>[교사 시점]</b>을 켜면 교탁에서 보는 방향으로 뒤집혀요.

## 꼭 알아 두세요

- 🔒 **명단은 내 브라우저 안에서만 써요.** 서버로 보내지 않고, 어디에도 올라가지 않아요.
- 💾 **마지막 명단과 배치는 이 브라우저에 저장돼요.** 공용 컴퓨터라면 다 쓴 뒤 빨간 휴지통 <b>[명단 초기화]</b>를 눌러 지워 주세요.
- 🔊 **START를 누르면 음악이 나와요.** 조용해야 하는 시간이면 START 왼쪽 소리 버튼으로 미리 꺼 두세요.

더 자세한 내용은 사이트 왼쪽 아래 <b>[개인정보처리방침]</b>에 있어요.

<details>
<summary><b>🛠 고치거나 직접 올리려는 분께</b></summary>

<br>

- **어떤 앱인가요?** 서버 없이 도는 정적 웹 앱이에요. 엑셀 읽기(SheetJS), 그림 저장(html2canvas), 글꼴(Google Fonts)만 바깥에서 불러와요.
- **내 컴퓨터에서 열기** · 이 폴더에서 아래를 실행하고 http://127.0.0.1:8765/ 을 열어요. 모듈 방식이라 `index.html` 을 더블클릭해서는 안 열려요.

  ```
  python -m http.server 8765 --bind 127.0.0.1
  ```

- **자리 공개 연출** · `js/view.js` · 캉캉 음원(`css/cancan.mp3`)을 바꾸면 박자 표(`BEATS`)도 다시 뽑아야 해요.
- **올릴 때** · `main` 에 푸시하면 Vercel과 GitHub Pages에 저절로 올라가요. 보안 헤더는 `vercel.json` 에 있어요.
- 진짜 학생 명단은 저장소에 올리지 마세요.

</details>

<p align="center"><sub>사용한 오픈소스: <a href="https://github.com/Choices-js/Choices">Choices.js</a>(MIT, <code>js/choices.LICENSE.txt</code>) · SheetJS · html2canvas<br>자리 공개 음악: 오펜바흐 「캉캉」, Musopen 녹음(<a href="https://commons.wikimedia.org/wiki/File:Offenbach_-_Orpheus_in_the_Underworld_-_Overture,_Can_Can_section.ogg">위키미디어 공용</a>)</sub></p>
