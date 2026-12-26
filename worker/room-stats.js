// 방 개수와 참가 인원 집계: chubbyedu-home/accounts/src/room-stats.js 로 보낸다.
// 실패하거나 늦어도 수업에는 영향이 없다. 학생에게는 아무 번호도 주지 않고 인원수만 센다.
const WAIT_MS = 800;

// 새 방을 알리고, 방을 만든 브라우저에 줄 쿠키가 오면 응답에 붙인다.
export async function withRoomOpened(response, request, env, service, room) {
  try {
    if (!env.CHUBBY_AUTH) return response;
    const result = await Promise.race([
      env.CHUBBY_AUTH.roomOpened({ service, room, cookie: request.headers.get("Cookie"), country: request.cf?.country }),
      new Promise((resolve) => setTimeout(resolve, WAIT_MS)),
    ]);
    if (!result?.setCookie) return response;
    const next = new Response(response.body, response);
    next.headers.append("Set-Cookie", result.setCookie);
    return next;
  } catch {
    return response;
  }
}

// 방에 모인 인원. 계정 서버가 가장 큰 값만 남긴다.
export async function reportPlayers(env, service, room, players) {
  try {
    if (env.CHUBBY_AUTH && players > 0) await env.CHUBBY_AUTH.roomPlayers({ service, room, players });
  } catch {}
}
