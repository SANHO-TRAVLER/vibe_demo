// GET /api/session → { authenticated }
// 앱은 이 주소가 있는지로 'DB 모드'인지 알아낸다 (로컬 python 서버로 열면 404 → 브라우저 저장만 씀).
// DB 설정(DATABASE_URL·APP_PASSWORD)이 없는 배포도 404 를 돌려줘 브라우저 저장 모드로 쓰게 한다
// (동료용 '로컬 저장 버전'은 같은 코드를 환경 변수 없이 배포한 것).
import { send, isAuthed } from './_lib.js';

export default function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'GET 만 됩니다' });
  if (!process.env.DATABASE_URL || !process.env.APP_PASSWORD) return send(res, 404, { local: true });
  return send(res, 200, { authenticated: isAuthed(req) });
}
