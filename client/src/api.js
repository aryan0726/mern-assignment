import axios from 'axios';
const http = axios.create({ baseURL: '/api/v1', withCredentials: true, headers: { 'X-Requested-With': 'DeployTrack' } });
export const api = (method, url, data, params) =>
  http({ method, url, data, params }).then((r) => r.data.data);
export const errorText = (e) => e.response?.data?.errors?.[0]?.message ?? e.response?.data?.message ?? 'Request failed';
