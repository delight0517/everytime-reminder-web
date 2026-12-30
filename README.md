# 챙겨줘 · 수업 알리미

모바일 준비물 체크리스트와 수업 캘린더를 함께 여는 웹앱입니다. 기존 수업 캘린더는 별도 탭으로 유지합니다.

## 실행

Node.js 20 이상에서 다음을 실행합니다.

```sh
npm run build
npm test
npm start
```

브라우저에서 http://localhost:3000 을 엽니다. 정적 파일과 MCP 서버는 같은 Worker에서 제공됩니다. HTTPS 배포가 필요합니다.

## GPT 연결

배포 주소의 `/api/mcp`가 Streamable HTTP JSON-RPC 엔드포인트입니다. 웹앱 상단 GPT 연결에서 주소를 복사할 수 있습니다. ChatGPT의 사용자 지정 앱 연결을 지원하는 계정에서 해당 주소로 연결합니다. 일반 사용자용 디렉터리 등록에는 별도의 제출 및 심사가 필요합니다.

제공 도구는 generate_packing_list, get_departure_checklist, mark_items_packed, export_reminders_markdown입니다. 목록 조회와 완료 처리는 호출에 포함된 데이터만 사용합니다. 결과의 items JSON은 웹앱 MCP 탭에서 가져올 수 있습니다. 웹앱의 로컬 저장소와 GPT 사이에는 자동 동기화가 없습니다.

## 기기와 알림

체크리스트는 브라우저 로컬 저장소에 저장됩니다. 홈 화면에 추가하면 PWA로 실행할 수 있습니다. 워치 화면과 Apple 미리알림용 Markdown 복사를 제공합니다. 시스템 알림은 브라우저 권한 및 기기 설정에 따릅니다. 앱이 닫혀 있을 때 정시 푸시와 네이티브 Apple Watch 앱은 제공하지 않습니다. 수업 캘린더 로그인은 기존 백엔드에 의존합니다.

## 배포

scripts/build.mjs가 HTML과 공개 자산을 포함하는 dist/server/index.js를 생성합니다. Worker의 기본 export는 fetch 핸들러입니다. Sites 배포 시 .openai/hosting.json에 프로젝트 ID와 mcp 기능을 지정합니다. 저장소와 배포 소스의 변경은 함께 관리하세요.

Sites 관리형 연결은 /mcp를 사용합니다. 공개 사용자 지정 MCP 연결에는 /api/mcp를 사용하세요. 공개 엔드포인트는 인증 없이 제공된 입력만 처리합니다.
