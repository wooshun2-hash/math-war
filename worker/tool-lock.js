// 도구 잠금: ChubbyEdu 관리자 화면에서 이 도구를 '유료'나 '교사 인증'으로 두면 새 방 만들기만 막는다.
// chubbyedu-home/accounts/src/tool-lock.js가 정하고, 여기서는 묻기만 한다. 학생 입장과 이미 만든 방에는 쓰지 않는다.
// 무료이거나 권한이 있으면 null, 잠겨 있으면 { message, action, href }.
// 계정 서버가 없거나 실패하거나 늦으면 null이라서 수업은 막히지 않는다.
const LOCK_WAIT_MS = 1500;

export async function toolLock(request, env, product, lang) {
  try {
    if (!env.CHUBBY_AUTH) return null;
    const lock = await Promise.race([
      env.CHUBBY_AUTH.toolLock({ product, lang, cookie: request.headers.get("Cookie"), country: request.cf?.country }),
      new Promise((resolve) => setTimeout(resolve, LOCK_WAIT_MS)),
    ]);
    return lock?.message ? lock : null;
  } catch {
    return null;
  }
}
