export function backend(config) {
  if (!/^https:\/\/[a-z\d-]+\.supabase\.co$/.test(config?.supabaseUrl ?? '') || !/^sb_publishable_[\w-]+$/.test(config?.supabasePublishableKey ?? '')) return null;
  let session = null;
  let refreshing = null;
  async function request(path, { method = 'GET', body, token, prefer } = {}) {
    const headers = { apikey: config.supabasePublishableKey };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
    const response = await fetch(config.supabaseUrl + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' });
    if (!response.ok) throw new Error(String(response.status));
    const result = await response.text();
    return result ? JSON.parse(result) : null;
  }
  async function rest(path, options = {}) {
    if (!session) throw new Error('401');
    if (session.expires_at * 1000 <= Date.now() + 30_000) {
      if (!refreshing) {
        const previous = session;
        refreshing = request('/auth/v1/token?grant_type=refresh_token', { method:'POST', body:{ refresh_token:previous.refresh_token } })
          .then(next=>{ if (session === previous) session = next; })
          .catch(error=>{ if (session === previous) session = null; throw error; })
          .finally(()=>{ refreshing=null; });
      }
      await refreshing;
    }
    if (!session) throw new Error('401');
    return request('/rest/v1/' + path, { ...options, token:session.access_token });
  }
  return {
    active: () => !!session,
    user: () => session?.user?.id,
    async login(email, password) {
      session = await request('/auth/v1/token?grant_type=password', { method:'POST', body:{email,password} });
      try {
        if (!await rest('rpc/radar_is_member', {method:'POST',body:{}})) throw new Error('403');
      } catch (error) {
        session = null;
        throw error;
      }
    },
    async logout() {
      const previous = session;
      session = null;
      if (previous) await request('/auth/v1/logout?scope=local', {method:'POST',token:previous.access_token});
    },
    people: () => rest('candidates?select=id,profile&order=id'),
    review: () => rest('candidate_review?select=url,title,source_id,detected_at&order=detected_at.desc&limit=100'),
    queue: body => rest('candidate_review?on_conflict=url&select=url', {method:'POST',body,prefer:'resolution=ignore-duplicates,return=representation'}),
    contacts: () => rest('contact_records?select=*&order=updated_at.desc'),
    history: () => rest('contact_history?select=person_id,action,occurred_at&order=occurred_at.desc&limit=100'),
    save: body => rest('contact_records?on_conflict=owner_id,person_id', {method:'POST',body,prefer:'resolution=merge-duplicates,return=minimal'}),
    remove: id => rest('contact_records?person_id=eq.' + encodeURIComponent(id), {method:'DELETE',prefer:'return=minimal'})
  };
}
