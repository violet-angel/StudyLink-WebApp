import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 1,
  duration: '30s',
  thresholds: {
    http_req_duration: ['p(95)<1000'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = 'https://studylink-webapp-backend.vercel.app';

export default function () {
  const response = http.get(`${BASE_URL}/api/health`);
  if (response.timings.duration >= 1000) {
    console.log(
      `SLOW REQUEST: ${response.timings.duration.toFixed(2)} ms`
    );
  }

  check(response, {
    'API responds with 200': (r) => r.status === 200,
    'Response time below 1 second': (r) => r.timings.duration < 1000,
  });

  sleep(1);
}
