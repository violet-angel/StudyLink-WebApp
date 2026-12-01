import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '10s', target: 5 },
    { duration: '10s', target: 10 },
    { duration: '20s', target: 20 },
    { duration: '30s', target: 20 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<1000'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = 'https://studylink-webapp-backend.vercel.app';

export default function () {
  const response = http.get(`${BASE_URL}/api/health`);
  if (response.timings.duration >= 1000) {
    console.log(JSON.stringify({
        message: 'SLOW REQUEST DETECTED',
        duration_ms: response.timings.duration,
        waiting_ms: response.timings.waiting,
        connecting_ms: response.timings.connecting,
        tls_ms: response.timings.tls_handshaking,
        status: response.status,
        iteration: __ITER,
        virtual_user: __VU,
    }));
 }

  check(response, {
    'API responds with 200': (r) => r.status === 200,
    'Response time below 1 second': (r) => r.timings.duration < 1000,
  });

  sleep(1);
}
