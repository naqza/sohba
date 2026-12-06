/* صحبة — social app front end (vanilla JS, Supabase) */
const CFG = window.SOHBA_CONFIG;
const sb = supabase.createClient(CFG.url, CFG.anon, {
  db: { schema: 'social' },
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});

const S = {
  me: null, session: null, theme: null, appearance: 'system', lang: 'ar',
  feed: [], feedCursor: null, feedDone: false, loadingFeed: false,
  notifUnread: 0, msgUnread: 0, chatTimer: null, badgeTimer: null,
  pending: null, // {file, kind, url}
  authMode: 'login'
};

/* ---------- tiny helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (n, cls = '') => `<svg class="i ${cls}"><use href="#i-${n}"/></svg>`;
const AV_COLORS = ['#4F46E5', '#0EA5A5', '#E5484D', '#D97706', '#7C3AED', '#0EA5E9', '#DB2777', '#059669'];
const colorFor = (id) => { let h = 0; for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) % 997; return AV_COLORS[h % AV_COLORS.length]; };
const initials = (name) => (String(name || '?').trim()[0] || '?');
function avatar(p, size = 40, extra = '') {
  const cls = `av av-${size} ${extra}`;
  if (p && p.avatar_url) return `<span class="${cls}" style="background:${colorFor(p.id)}"><img src="${esc(p.avatar_url)}" alt="" loading="lazy"></span>`;
  return `<span class="${cls}" style="background:${colorFor(p && p.id)}">${esc(initials(p && p.name))}</span>`;
}
function timeAgo(ts) {
  const d = new Date(ts), diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'الآن';
  if (diff < 3600) return `قبل ${Math.floor(diff / 60)} د`;
  if (diff < 86400) return `قبل ${Math.floor(diff / 3600)} س`;
  if (diff < 604800) { const n = Math.floor(diff / 86400); return n === 1 ? 'أمس' : `قبل ${n} أيام`; }
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }).format(d);
}
const clock = (ts) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}
function openSheet(html) { const s = $('#sheet'); s.innerHTML = `<div class="sheet-inner">${html}</div>`; s.hidden = false; s.classList.toggle('over', !!document.querySelector('.story-view')); }
function closeSheet() { const s = $('#sheet'); s.hidden = true; s.innerHTML = ''; }
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });

function emptyState(iconName, title, sub = '') {
  return `<div class="empty"><div class="big">${icon(iconName)}</div><div><b>${esc(title)}</b></div>${sub ? `<div class="small">${esc(sub)}</div>` : ''}</div>`;
}

/* ---------- theme + language ---------- */
const APP_VERSION = '1.1.0';
const I18N = {
  ar: {
    settings: 'الإعدادات', appearance: 'المظهر', system: 'النظام', light: 'فاتح', dark: 'غامق',
    language: 'اللغة', account: 'الحساب', editProfile: 'الاسم والنبذة والصورة', phone: 'رقم الهاتف',
    password: 'تغيير كلمة المرور', logout: 'تسجيل الخروج', notif: 'الإشعارات', reactions: 'التفاعلات',
    comments: 'التعليقات', follows: 'المتابعات', messages: 'الرسائل', groupPosts: 'منشورات المجموعات',
    privacy: 'الخصوصية', about: 'عن التطبيق', version: 'الإصدار', install: 'تثبيت التطبيق',
    home: 'الرئيسية', reels: 'الريلز', friends: 'الأصدقاء', groups: 'المجموعات', notifs: 'الإشعارات', me: 'حسابي'
  },
  en: {
    settings: 'Settings', appearance: 'Appearance', system: 'System', light: 'Light', dark: 'Dark',
    language: 'Language', account: 'Account', editProfile: 'Name, bio and photo', phone: 'Phone number',
    password: 'Change password', logout: 'Log out', notif: 'Notifications', reactions: 'Reactions',
    comments: 'Comments', follows: 'Follows', messages: 'Messages', groupPosts: 'Group posts',
    privacy: 'Privacy', about: 'About', version: 'Version', install: 'Install app',
    home: 'Home', reels: 'Reels', friends: 'Friends', groups: 'Groups', notifs: 'Notifications', me: 'Profile'
  }
};
const L = (k) => ((I18N[S.lang] || I18N.ar)[k] || I18N.ar[k] || k);
const NAV_KEYS = { '#/feed': 'home', '#/reels': 'reels', '#/people': 'friends', '#/groups': 'groups', '#/notifications': 'notifs', '#/me': 'me' };
function initTheme() {
  S.appearance = localStorage.getItem('sohba.appearance') || localStorage.getItem('sohba.theme') || 'system';
  applyTheme();
}
function applyTheme() {
  const a = S.appearance || 'system';
  const dark = a === 'dark' || (a === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  S.theme = dark ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', S.theme);
  const meta = $('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', S.theme === 'dark' ? '#0A0C13' : '#4F46E5');
}
function setAppearance(a) { S.appearance = a; try { localStorage.setItem('sohba.appearance', a); } catch (e) { } applyTheme(); render(); }
function toggleTheme() { setAppearance(S.theme === 'dark' ? 'light' : 'dark'); }
function initLang() { S.lang = localStorage.getItem('sohba.lang') || 'ar'; applyLang(); }
function applyLang() {
  const l = S.lang || 'ar';
  document.documentElement.setAttribute('lang', l);
  document.documentElement.setAttribute('dir', l === 'en' ? 'ltr' : 'rtl');
  $$('#tabs .tab').forEach((a) => {
    const sp = a.querySelector(':scope > span:not(.tab-av)');
    const k = NAV_KEYS[a.dataset.nav];
    if (sp && k) sp.textContent = L(k);
  });
}
function setLang(l) { S.lang = l; try { localStorage.setItem('sohba.lang', l); } catch (e) { } applyLang(); render(); }

/* ---------- auth ---------- */
function normPhone(raw) {
  let v = String(raw || '').replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (v.startsWith('00')) v = v.slice(2);
  if (v.startsWith('20')) v = v;
  else if (v.startsWith('0')) v = '20' + v.slice(1);
  else if (v.length === 10 && v.startsWith('1')) v = '20' + v;
  return v;
}
const emailFor = (phone) => `p${phone}@users.sohba.app`;

async function doSignup(name, phone, password) {
  const { data, error } = await sb.auth.signUp({
    email: emailFor(phone), password,
    options: { data: { name, phone } }
  });
  if (error) throw new Error(translateAuthError(error.message));
  if (!data.session) throw new Error('تعذر إنشاء الحساب، حاول تاني.');
  S.session = data.session;
  await loadMe();
  return data;
}
async function doLogin(phone, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email: emailFor(phone), password });
  if (error) throw new Error(translateAuthError(error.message));
  S.session = data.session;
  await loadMe();
}
function translateAuthError(m = '') {
  const s = String(m).toLowerCase();
  if (s.includes('already registered') || s.includes('already been registered')) return 'الرقم ده مسجل قبل كده، جرّب تسجيل الدخول.';
  if (s.includes('invalid login')) return 'الرقم أو كلمة السر غلط.';
  if (s.includes('password should be')) return 'كلمة السر قصيرة، لازم 6 حروف على الأقل.';
  if (s.includes('rate limit') || s.includes('too many')) return 'محاولات كتير، استنى شوية وجرّب تاني.';
  return 'حصل خطأ، جرّب تاني.';
}
async function loadMe() {
  const { data: { session } } = await sb.auth.getSession();
  S.session = session;
  if (!session) { S.me = null; return null; }
  const { data, error } = await sb.from('profiles').select('id,name,bio,avatar_url,created_at').eq('id', session.user.id).maybeSingle();
  if (error) { toast('تعذر تحميل البروفايل'); }
  S.me = data || { id: session.user.id, name: 'مستخدم', bio: '', avatar_url: null };
  return S.me;
}
async function logout() {
  await sb.auth.signOut();
  S.me = null; S.session = null; S.feed = []; S.feedDone = false; S.feedCursor = null;
  stopPollers(); location.hash = '#/auth'; render();
}

/* ---------- router ---------- */
function route() {
  const h = location.hash || '#/feed';
  const [path, arg] = h.replace(/^#\/?/, '').split('/');
  return { name: path || 'feed', arg };
}
function nav(h) { if (location.hash === h) render(); else location.hash = h; }

async function render() {
  const { name, arg } = route();
  const authed = !!S.session;
  if (!authed && name !== 'auth') { S.afterAuth = location.hash; location.hash = '#/auth'; return; }
  if (authed && name === 'auth') { location.hash = S.afterAuth || '#/feed'; S.afterAuth = null; return; }

  const appbar = $('#appbar'), tabs = $('#tabs');
  appbar.hidden = !authed; tabs.hidden = !authed || name === 'chat';
  $$('.tab').forEach(t => t.classList.toggle('on', t.dataset.nav === '#/' + name || (name === 'post' && t.dataset.nav === '#/feed')));
  applyLang();
  applyLang();
  document.body.classList.toggle('t3d', name === 'feed');
  stopChatPolling();
  if (name !== 'chat') stopChatPolling();

  if (!authed) { appbar.hidden = true; tabs.hidden = true; await screenAuth(); return; }
  switch (name) {
    case 'feed': await screenFeed(); break;
    case 'post': await screenPost(arg); break;
    case 'u': await screenProfile(arg); break;
    case 'me': await screenProfile(S.me.id); break;
    case 'edit': await screenEdit(); break;
    case 'people': await screenPeople(); break;
    case 'groups': await screenGroups(); break;
    case 'g': await screenGroup(arg); break;
    case 'reels': await screenReels(); break;
    case 'messages': await screenMessages(); break;
    case 'chat': await screenChat(arg); break;
    case 'notifications': await screenNotifications(); break;
    case 'settings': await screenSettings(); break;
    case 'compose': await screenCompose(); break;
    default: await screenFeed();
  }
}

function setAppbar(title, start = '', end = '') {
  if (title && !title.includes('brand-dot')) title = `<span class="brand-dot">S</span>` + title;
  $('#appbar-title').innerHTML = title;
  $('#appbar-start').innerHTML = start;
  $('#appbar-end').innerHTML = end;
  $$('[data-act]', $('#appbar')).forEach(b => b.onclick = () => ACT[b.dataset.act] && ACT[b.dataset.act](b));
}
const themeBtn = () => `<button class="icon-btn" data-act="theme" aria-label="الوضع الليلي">${icon(S.theme === 'dark' ? 'sun' : 'moon')}</button>`;
const backBtn = (h) => `<button class="icon-btn" data-act="back" data-h="${esc(h)}" aria-label="رجوع">${icon('back')}</button>`;
const bellBtn = () => `<button class="icon-btn" data-act="bell" aria-label="الإشعارات">${icon('bell')}${S.notifUnread ? `<em class="dot">${S.notifUnread > 9 ? '9+' : S.notifUnread}</em>` : ''}</button>`;
const msgBtn = () => `<button class="icon-btn" data-act="messages" aria-label="الرسائل">${icon('chat')}${S.msgUnread ? `<em class="dot" id="hd-dot-msg">${S.msgUnread > 9 ? '9+' : S.msgUnread}</em>` : ''}</button>`;

const ACT = {
  theme: () => toggleTheme(),
  back: (b) => { const h = b.dataset.h; if (history.length > 1) history.back(); else nav(h || '#/feed'); },
  bell: () => nav('#/notifications'),
  messages: () => nav('#/messages'),
  logout: () => logout(),
  compose: () => nav('#/compose')
};

/* ---------- badges ---------- */
async function refreshBadges() {
  if (!S.session) return;
  const [n, c] = await Promise.all([
    sb.from('notifications').select('id', { count: 'exact', head: true }).eq('is_read', false),
    sb.rpc('my_conversations')
  ]);
  S.notifUnread = n.count || 0;
  S.msgUnread = (c.data || []).reduce((a, x) => a + (x.unread || 0), 0);
  const dm = $('#tab-msg');
  if (dm) { dm.hidden = !S.msgUnread; dm.textContent = S.msgUnread > 9 ? '9+' : S.msgUnread; }
  const tm = $('#tab-me');
  if (tm && S.me) tm.innerHTML = avatar(S.me, 26);
  const tn = $('#tab-notif');
  if (tn) {
    tn.hidden = !S.notifUnread;
    tn.textContent = S.notifUnread > 9 ? '9+' : S.notifUnread;
  }
  const hd = $('[data-act=messages]');
  if (hd) {
    const hdot = hd.querySelector('.dot');
    if (S.msgUnread && !hdot) hd.insertAdjacentHTML('beforeend', `<em class="dot" id="hd-dot-msg">${S.msgUnread > 9 ? '9+' : S.msgUnread}</em>`);
    else if (S.msgUnread && hdot) hdot.textContent = S.msgUnread > 9 ? '9+' : S.msgUnread;
    else if (!S.msgUnread && hdot) hdot.remove();
  }
  const bell = $('[data-act=bell]');
  if (bell) {
    const dot = bell.querySelector('.dot');
    if (S.notifUnread && !dot) bell.insertAdjacentHTML('beforeend', `<em class="dot">${S.notifUnread > 9 ? '9+' : S.notifUnread}</em>`);
    else if (S.notifUnread && dot) dot.textContent = S.notifUnread > 9 ? '9+' : S.notifUnread;
    else if (!S.notifUnread && dot) dot.remove();
  }
}
function startPollers() {
  stopPollers();
  refreshBadges();
  S.badgeTimer = setInterval(refreshBadges, 30000);
}
function stopPollers() { if (S.badgeTimer) clearInterval(S.badgeTimer); S.badgeTimer = null; }
function stopChatPolling() { if (S.chatTimer) clearInterval(S.chatTimer); S.chatTimer = null; }

/* ---------- data helpers ---------- */
const POST_SELECT = 'id,body,image_url,video_url,is_reel,created_at,group_id,author:profiles!posts_author_id_fkey(id,name,avatar_url),likes:post_likes(count),comments:comments(count),grp:groups(id,name)';

const REACTIONS = [
  { k: 'like',  e: '👍', label: 'إعجاب',  verb: 'أعجب بمنشورك' },
  { k: 'love',  e: '❤️', label: 'أحب',    verb: 'أحب منشورك' },
  { k: 'care',  e: '🤗', label: 'اهتمام', verb: 'اهتم بمنشورك' },
  { k: 'laugh', e: '😂', label: 'ضحك',    verb: 'ضحك على منشورك' },
  { k: 'sad',   e: '😢', label: 'حزن',    verb: 'حزن على منشورك' },
  { k: 'angry', e: '😡', label: 'غضب',    verb: 'غضب من منشورك' }
];
const RX = {};
const rxOf = (k) => REACTIONS.find(r => r.k === (k || 'like')) || REACTIONS[0];

async function loadReactions(ids) {
  if (!ids || !ids.length) return;
  const [{ data: mine }, { data: sums }] = await Promise.all([
    sb.from('post_likes').select('post_id,reaction').eq('user_id', S.me.id).in('post_id', ids),
    sb.rpc('post_reactions', { p_ids: ids })
  ]);
  ids.forEach(id => { RX[id] = { mine: null, counts: {}, total: 0 }; });
  (sums || []).forEach(r => { const st = RX[r.post_id]; if (!st) return; st.counts[r.reaction] = r.cnt; st.total += r.cnt; });
  (mine || []).forEach(r => { if (RX[r.post_id]) RX[r.post_id].mine = r.reaction; });
}

function rxSummaryHTML(postId) {
  const st = RX[postId];
  if (!st || !st.total) return `<button class="rx-sum" data-rx-sum="${postId}" hidden></button>`;
  const items = REACTIONS.map(r => r.k).filter(k => st.counts[k]);
  return `<button class="rx-sum" data-rx-sum="${postId}">${items.map(k => `<span class="rx-chip">${rxOf(k).e}<b>${st.counts[k]}</b></span>`).join('')}<span class="rx-total">${st.total}</span></button>`;
}

function rxButtonHTML(postId) {
  const st = RX[postId];
  if (st && st.mine) { const r = rxOf(st.mine); return `<span class="rx-emoji">${r.e}</span><span>${r.label}</span>`; }
  return `${icon('heart')}<span>إعجاب</span>`;
}

function postHTML(p) {
  const cnt = (arr) => (arr && arr[0] && typeof arr[0].count === 'number') ? arr[0].count : 0;
  const comments = cnt(p.comments);
  const mine = p.author && p.author.id === S.me.id;
  const st = RX[p.id];
  const hidden = hiddenPosts().includes(p.id);
  if (hidden) return '';
  return `<article class="post" data-post="${p.id}">
    <div class="post-head">
      <a href="#/u/${p.author.id}" class="post-av">${avatar(p.author, 40)}</a>
      <div class="grow">
        <a href="#/u/${p.author.id}" class="post-name ellipsis">${esc(p.author.name)}</a>
        <div class="post-meta"><span>${timeAgo(p.created_at)}</span><span>·</span>${p.grp ? `<a href="#/g/${p.grp.id}" class="post-group-tag">${icon('group')}<span>${esc(p.grp.name)}</span></a>` : `<span class="muted">${icon('users')}</span>`}</div>
      </div>
      <div class="post-tools">
        <button class="icon-btn" data-menu="${p.id}" aria-label="خيارات">${icon('more')}</button>
        <button class="icon-btn" data-hide="${p.id}" aria-label="إخفاء المنشور">${icon('x')}</button>
      </div>
    </div>
    ${p.body ? `<div class="post-body">${esc(p.body)}</div>` : ''}
    ${p.image_url ? `<div class="post-media"><img src="${esc(p.image_url)}" alt="" loading="lazy"></div>` : ''}
    ${p.video_url ? `<div class="post-media"><video src="${esc(p.video_url)}" controls playsinline preload="metadata"></video></div>` : ''}
    <div class="post-stats">
      ${rxSummaryHTML(p.id)}<span class="spacer"></span>
      <span>${comments ? `${comments} تعليق` : ''}</span>
    </div>
    <div class="post-actions">
      <button data-react="${p.id}" class="${st && st.mine ? 'on' : ''}">${rxButtonHTML(p.id)}</button>
      <button data-open="${p.id}">${icon('comment')}<span>تعليق</span></button>
      <button data-share="${p.id}">${icon('send')}<span>مشاركة</span></button>
    </div>
  </article>`;
}

function hiddenPosts() { try { return JSON.parse(localStorage.getItem('sohbaHiddenPosts') || '[]'); } catch (e) { return []; } }
function hidePost(id) {
  const list = hiddenPosts(); if (!list.includes(id)) list.push(id);
  try { localStorage.setItem('sohbaHiddenPosts', JSON.stringify(list)); } catch (e) { }
  $$(`[data-post="${id}"]`).forEach((n) => n.remove());
  toast('اتخفى المنشور من الفيد');
}
function openPostMenu(id) {
  const mine = !!$(`[data-post="${id}"] [data-del="${id}"]`);
  openSheet(`<h3>خيارات المنشور</h3>
    <div class="list">
      <button class="list-row" data-pm="copy">${icon('share')}<div class="grow" style="text-align:start"><div class="t">نسخ الرابط</div></div></button>
      <button class="list-row" data-pm="hide">${icon('x')}<div class="grow" style="text-align:start"><div class="t">إخفاء المنشور</div><div class="s">مش هتشوفه تاني في الفيد</div></div></button>
      <button class="list-row" data-pm="save">${icon('heart')}<div class="grow" style="text-align:start"><div class="t">حفظ المنشور</div><div class="s">هتلاقيه في المحفوظات</div></div></button>
      ${mine ? `<button class="list-row" data-pm="del">${icon('trash')}<div class="grow" style="text-align:start"><div class="t">حذف المنشور</div></div></button>` : ''}
    </div>`);
  $('#sheet [data-pm=copy]').onclick = async () => { const ok = await copyText(postLink(id)); toast(ok ? 'اتنسخ الرابط' : 'مش قادر أنسخ'); closeSheet(); };
  $('#sheet [data-pm=hide]').onclick = () => { closeSheet(); hidePost(id); };
  $('#sheet [data-pm=save]').onclick = () => {
    try { const l = JSON.parse(localStorage.getItem('sohbaSaved') || '[]'); if (!l.includes(id)) l.push(id); localStorage.setItem('sohbaSaved', JSON.stringify(l)); } catch (e) { }
    closeSheet(); toast('اتحفظ');
  };
  const del = $('#sheet [data-pm=del]'); if (del) del.onclick = () => { closeSheet(); deletePost(id); };
}

/* ---------- stories ---------- */
let STORY_DATA = [];
function storyGroups(rows) {
  const map = new Map();
  (rows || []).forEach((r) => {
    const g = map.get(r.author_id) || { author: { id: r.author_id, name: r.name, avatar_url: r.avatar_url }, items: [], seenAll: true };
    g.items.push(r);
    if (!r.seen) g.seenAll = false;
    map.set(r.author_id, g);
  });
  return [...map.values()];
}
function storiesHTML() {
  const groups = storyGroups(STORY_DATA);
  const mine = groups.find((g) => g.author.id === S.me.id);
  const others = groups.filter((g) => g.author.id !== S.me.id);
  return `<div class="stories" id="stories-row">
    <button class="story-card create" id="story-create" aria-label="إنشاء ستوري">
      <div class="story-top">${avatar(S.me, 40)}</div>
      <div class="story-plus">+</div>
      <span class="story-name">إنشاء ستوري</span>
    </button>
    ${others.map((g) => {
      const first = g.items[0];
      const bg = first.media_type === 'video' ? '' : `style="background-image:url('${esc(first.media_url)}');background-size:cover;background-position:center"`;
      return `<button class="story-card" data-story="${g.author.id}" ${bg} aria-label="ستوري ${esc(g.author.name)}">
        ${first.media_type === 'video' ? `<video class="story-bg" src="${esc(first.media_url)}" muted playsinline preload="metadata"></video>` : ''}
        <span class="story-ring ${g.seenAll ? 'seen' : ''}">${avatar(g.author, 34)}</span>
        <span class="story-name">${esc(g.author.name)}</span>
      </button>`;
    }).join('')}
    ${mine ? `<button class="story-card" data-story="${S.me.id}" style="background-image:url('${esc(mine.items[0].media_url)}');background-size:cover;background-position:center" aria-label="ستوريك">
        <span class="story-mine">ستوريك</span>
        <span class="story-ring seen">${avatar(S.me, 34)}</span>
        <span class="story-name">${esc(S.me.name)}</span>
      </button>` : ''}
  </div>`;
}
async function loadStories() {
  const { data } = await sb.rpc('story_feed');
  STORY_DATA = (data || []).map((r) => ({ ...r, id: r.story_id }));
  const row = $('#stories-row');
  if (row) {
    const groups = storyGroups(STORY_DATA);
    row.outerHTML = storiesHTML();
    bindStories();
    const fresh = $('#stories-row');
    if (fresh) { fresh.scrollLeft = 0; requestAnimationFrame(() => { fresh.scrollLeft = 0; }); }
  }
}
function bindStories() {
  const row = $('#stories-row');
  if (!row) return;
  const c = $('#story-create'); if (c) c.onclick = createStory;
  $$('[data-story]', row).forEach((b) => b.onclick = () => {
    const groups = storyGroups(STORY_DATA);
    const g = groups.find((x) => x.author.id === b.dataset.story);
    if (g) openStoryViewer(groups, groups.indexOf(g), 0);
  });
}
function createStory() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*,video/*';
  inp.onchange = async () => {
    const file = inp.files && inp.files[0]; if (!file) return;
    const isVid = (file.type || '').startsWith('video');
    if (file.size > 45 * 1024 * 1024) return toast('الملف كبير، أقصى حجم ٤٥ ميجا');
    const bar = document.createElement('div');
    bar.className = 'toast'; bar.textContent = 'بنرفع الستوري...'; document.body.appendChild(bar);
    try {
      const ext = (file.name.split('.').pop() || (isVid ? 'mp4' : 'jpg')).toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
      const path = `${S.me.id}/stories-${Date.now()}.${ext}`;
      const { error } = await sb.storage.from('social').upload(path, file, { contentType: file.type || undefined });
      if (error) throw new Error('الرفع فشل');
      const { data } = sb.storage.from('social').getPublicUrl(path);
      const { error: e2 } = await sb.from('stories').insert({ author_id: S.me.id, media_url: data.publicUrl, media_type: isVid ? 'video' : 'image' });
      if (e2) throw new Error(e2.message);
      bar.remove();
      toast('اتنشر الستوري، هيقعد ٢٤ ساعة');
      await loadStories();
    } catch (e) { bar.remove(); toast('مش قادر أنشر الستوري'); }
  };
  inp.click();
}
const STORY_RX = {};
async function loadStoryRx(ids) {
  if (!ids || !ids.length) return;
  const { data } = await sb.from('story_reactions').select('story_id,reaction').eq('user_id', S.me.id).in('story_id', ids);
  (data || []).forEach((r) => { STORY_RX[r.story_id] = r.reaction; });
}
async function reactStory(sid, reaction, btn) {
  const prev = STORY_RX[sid];
  STORY_RX[sid] = reaction;
  if (btn && btn.parentElement) $$('.rx-btn', btn.parentElement).forEach((b) => b.classList.toggle('on', b.dataset.storyRx === reaction));
  let res;
  if (prev) res = await sb.from('story_reactions').update({ reaction }).eq('story_id', sid).eq('user_id', S.me.id);
  else res = await sb.from('story_reactions').insert({ story_id: sid, user_id: S.me.id, reaction });
  if (res && res.error) { if (prev) STORY_RX[sid] = prev; else delete STORY_RX[sid]; toast('التفاعل مش راضي يتسجل'); }
}
function storyRxBar(sid) {
  const mine = STORY_RX[sid];
  return `<div class="story-rx">${REACTIONS.map((r) => `<button class="rx-btn ${mine === r.k ? 'on' : ''}" data-story-rx="${r.k}" aria-label="${r.label}" title="${r.label}">${r.e}</button>`).join('')}</div>`;
}

function openStoryViewer(groups, gi, si) {
  let g = gi, i = si, timer = null;
  const el = document.createElement('div');
  el.className = 'story-view';
  document.body.appendChild(el);
  loadStoryRx([].concat(...groups.map((x) => x.items.map((it) => it.id)))).then(() => { if (el.isConnected) draw(); });
  const close = () => { clearInterval(timer); el.remove(); loadStories(); };
  const draw = () => {
    clearInterval(timer);
    const grp = groups[g]; if (!grp) return close();
    const it = grp.items[i]; if (!it) return close();
    const mine = grp.author.id === S.me.id;
    const elapsed = Math.max(0, (Date.now() - new Date(it.created_at).getTime()) / 1000);
    el.innerHTML = `
      <div class="story-bars">${grp.items.map((x, k) => `<i><b style="width:${k < i ? 100 : 0}%" data-bar="${k}"></b></i>`).join('')}</div>
      <div class="story-head">
        ${avatar(grp.author, 34)}
        <div class="grow"><b>${esc(grp.author.name)}</b><br><span>${timeAgo(it.created_at)}</span></div>
        <button class="icon-btn" data-sv="close" aria-label="قفل" style="color:#fff">${icon('x')}</button>
      </div>
      <div class="story-stage">
        ${it.media_type === 'video'
        ? `<video src="${esc(it.media_url)}" autoplay playsinline></video>`
        : `<img src="${esc(it.media_url)}" alt="">`}
        ${it.caption ? `<div class="story-cap">${esc(it.caption)}</div>` : ''}
        <div class="story-nav prev" data-sv="prev"></div>
        <div class="story-nav next" data-sv="next"></div>
      </div>
      <div class="story-foot">
        ${mine ? `<button data-sv="views" id="sv-views">${icon('users')} <span>المشاهدات</span></button><span class="story-rx-hint">شوف تفاعل اللي شافوا الستوري</span>` : storyRxBar(it.id)}
      </div>`;
    const bar = el.querySelector(`[data-bar="${i}"]`);
    if (bar) bar.style.width = '100%';
    if (!mine) sb.from('story_views').insert({ story_id: it.id, viewer_id: S.me.id }).then(() => { });
    const dur = it.media_type === 'video' ? 15000 : 6000;
    let t0 = Date.now();
    timer = setInterval(() => {
      const p = Math.min(100, ((Date.now() - t0) / dur) * 100);
      if (bar) bar.style.width = (i === 0 && elapsed < dur ? Math.max(p, 0) : p) + '%';
      if (p >= 100) next();
    }, 100);
    const next = () => {
      if (i + 1 < grp.items.length) { i++; draw(); }
      else if (g + 1 < groups.length) { g++; i = 0; draw(); }
      else close();
    };
    const prev = () => {
      if (i > 0) { i--; draw(); }
      else if (g > 0) { g--; i = groups[g].items.length - 1; draw(); }
      else { t0 = Date.now(); }
    };
    $$('[data-sv]', el).forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      const a = b.dataset.sv;
      if (a === 'close') close();
      else if (a === 'next') next();
      else if (a === 'prev') prev();
      else if (a === 'views') showStoryViews(it.id);
    });
    $$('[data-story-rx]', el).forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      reactStory(it.id, b.dataset.storyRx, b);
    });
  };
  draw();
}
async function showStoryViews(sid) {
  const { data } = await sb.rpc('story_viewers', { sid });
  const list = data || [];
  const counts = {};
  list.forEach((v) => { if (v.reaction) counts[v.reaction] = (counts[v.reaction] || 0) + 1; });
  const sum = REACTIONS.filter((r) => counts[r.k]).map((r) => `<span class="rx-sum"><span>${r.e}</span>${counts[r.k]}</span>`).join('');
  openSheet(`<h3>المشاهدات (${list.length})</h3>
    ${sum ? `<div class="rx-sums">${sum}</div>` : ''}
    ${list.length ? `<div class="list">${list.map((v) => `<div class="list-row">${avatar({ id: v.viewer_id, name: v.name, avatar_url: v.avatar_url }, 40)}<div class="grow"><div class="t">${esc(v.name)}</div><div class="s">${timeAgo(v.viewed_at)}</div></div>${v.reaction ? `<span class="n-rx">${rxOf(v.reaction).e}</span>` : ''}</div>`).join('')}</div>`
      : `<p class="muted small">لسه محدش شاف الستوري.</p>`}`);
}

function bindPostList(root) {
  root.addEventListener('click', (e) => {
    const sum = e.target.closest('[data-rx-sum]');
    if (sum) { e.preventDefault(); e.stopPropagation(); return openReactors(sum.dataset.rxSum); }
    const hide = e.target.closest('[data-hide]');
    if (hide) { e.preventDefault(); e.stopPropagation(); return hidePost(hide.dataset.hide); }
    const menu = e.target.closest('[data-menu]');
    if (menu) { e.preventDefault(); e.stopPropagation(); return openPostMenu(menu.dataset.menu); }
    const del = e.target.closest('[data-del]');
    if (del) { e.preventDefault(); return deletePost(del.dataset.del); }
    const open = e.target.closest('[data-open]');
    if (open) { e.preventDefault(); return nav('#/post/' + open.dataset.open); }
    const share = e.target.closest('[data-share]');
    if (share) { e.preventDefault(); e.stopPropagation(); return openShare(share.dataset.share); }
    const card = e.target.closest('.post');
    if (card && !e.target.closest('a,button,video')) nav('#/post/' + card.dataset.post);
  });
  let pressTimer = null, longPressed = false, pressedId = null;
  root.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-react]');
    if (!b) return;
    longPressed = false; pressedId = b.dataset.react;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => { longPressed = true; openReactionPicker(b, b.dataset.react); }, 400);
  });
  const cancel = () => { clearTimeout(pressTimer); };
  root.addEventListener('pointerup', (e) => {
    const b = e.target.closest('[data-react]');
    if (!b) return;
    clearTimeout(pressTimer);
    if (longPressed) { longPressed = false; return; }
    e.preventDefault();
    const st = RX[b.dataset.react];
    setReaction(b.dataset.react, st && st.mine ? null : 'like');
  });
  root.addEventListener('pointercancel', cancel);
  root.addEventListener('pointerleave', cancel, true);
}

let pickerEl = null;
function closeReactionPicker() { if (pickerEl) { pickerEl.remove(); pickerEl = null; } }
function openReactionPicker(btn, postId) {
  closeReactionPicker();
  const r = btn.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'rx-picker';
  el.innerHTML = REACTIONS.map(x => `<button class="rx-opt" data-rx="${x.k}" aria-label="${x.label}"><span>${x.e}</span><i>${x.label}</i></button>`).join('');
  document.body.appendChild(el);
  const w = el.offsetWidth || 300, h = el.offsetHeight || 64;
  let left = r.left + r.width / 2 - w / 2;
  left = Math.max(8, Math.min(window.innerWidth - w - 8, left));
  el.style.left = left + 'px';
  el.style.top = Math.max(8, r.top - h - 10) + 'px';
  el.querySelectorAll('[data-rx]').forEach(b => {
    b.onclick = (ev) => {
      ev.stopPropagation();
      const k = b.dataset.rx;
      const st = RX[postId];
      setReaction(postId, st && st.mine === k ? null : k);
      closeReactionPicker();
    };
  });
  pickerEl = el;
  if (!window.__rxDocBound) {
    window.__rxDocBound = true;
    document.addEventListener('click', (e) => { if (!e.target.closest('.rx-picker')) closeReactionPicker(); });
    window.addEventListener('scroll', closeReactionPicker, true);
  }
}

function paintReaction(postId) {
  $$(`[data-rx-sum="${postId}"]`).forEach(el => { el.outerHTML = rxSummaryHTML(postId); });
  $$(`[data-react="${postId}"]`).forEach(b => {
    b.innerHTML = rxButtonHTML(postId);
    b.classList.toggle('on', !!(RX[postId] && RX[postId].mine));
  });
}

async function setReaction(postId, reaction) {
  const before = RX[postId] || { mine: null, counts: {}, total: 0 };
  const prevMine = before.mine;
  if (prevMine === reaction) return;
  const counts = Object.assign({}, before.counts);
  if (prevMine) { counts[prevMine] = Math.max(0, (counts[prevMine] || 1) - 1); if (!counts[prevMine]) delete counts[prevMine]; }
  if (reaction) counts[reaction] = (counts[reaction] || 0) + 1;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  RX[postId] = { mine: reaction, counts, total };
  paintReaction(postId);
  let res;
  if (!reaction) res = await sb.from('post_likes').delete().eq('post_id', postId).eq('user_id', S.me.id);
  else if (prevMine) res = await sb.from('post_likes').update({ reaction }).eq('post_id', postId).eq('user_id', S.me.id);
  else res = await sb.from('post_likes').insert({ post_id: postId, user_id: S.me.id, reaction });
  if (res.error) {
    RX[postId] = before; paintReaction(postId);
    toast('مش قادر أسجل التفاعل، جرّب تاني');
  }
}

async function openReactors(postId) {
  const { data, error } = await sb.rpc('post_reactors', { p_post: postId });
  if (error || !data || !data.length) return;
  const groups = {};
  data.forEach(x => { (groups[x.reaction] = groups[x.reaction] || []).push(x); });
  const order = REACTIONS.map(r => r.k).filter(k => groups[k]);
  openSheet(`<h3>التفاعلات</h3>` + order.map(k => `
    <div class="rx-group">
      <div class="rx-group-head"><span class="rx-emoji">${rxOf(k).e}</span><b>${groups[k].length}</b></div>
      ${groups[k].map(u => `<a class="list-row" href="#/u/${u.user_id}" data-close-sheet>
        ${avatar({ id: u.user_id, name: u.name, avatar_url: u.avatar_url }, 40)}
        <div class="grow"><div class="t">${esc(u.name)}</div></div><span class="rx-emoji">${rxOf(k).e}</span></a>`).join('')}
    </div>`).join(''));
  $$('#sheet [data-close-sheet]').forEach(a => a.onclick = () => closeSheet());
}

function postLink(postId) {
  return location.origin + location.pathname + '#/post/' + postId;
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) { }
  try {
    const ta = document.createElement('textarea');
    ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch (e) { return false; }
}
async function openShare(postId) {
  const url = postLink(postId);
  openSheet(`<h3>مشاركة المنشور</h3>
    <div class="share-grid">
      <button class="share-opt" data-share-act="copy"><span class="share-ico">🔗</span><b>نسخ الرابط</b></button>
      <button class="share-opt" data-share-act="native"><span class="share-ico">${icon('share')}</span><b>مشاركة عبر…</b></button>
      <button class="share-opt" data-share-act="msg"><span class="share-ico">💬</span><b>إرسال في رسالة</b></button>
    </div>
    <div class="link-box"><input id="share-url" readonly value="${esc(url)}"><button class="btn btn-sm" id="share-copy2">نسخ</button></div>
    <div id="share-send" hidden style="margin-top:14px"></div>`);
  const doCopy = async () => { const ok = await copyText(url); toast(ok ? 'اتنسخ الرابط' : 'انسخ الرابط من الخانة'); };
  $('#sheet [data-share-act=copy]').onclick = doCopy;
  $('#share-copy2').onclick = doCopy;
  $('#sheet [data-share-act=native]').onclick = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: 'صحبة', text: 'شوف المنشور ده على صحبة', url }); closeSheet(); }
      catch (e) { }
    } else { await doCopy(); }
  };
  $('#sheet [data-share-act=msg]').onclick = async () => {
    const box = $('#share-send');
    box.hidden = false;
    box.innerHTML = '<div class="skel" style="height:56px"></div>';
    const { data: fol } = await sb.from('follows').select('following_id').eq('follower_id', S.me.id);
    const ids = (fol || []).map(x => x.following_id);
    if (!ids.length) { box.innerHTML = '<div class="small muted">متابعش حد لسه. افتح بروفايل أي حد وابعتله الرسالة من هناك.</div>'; return; }
    const { data: ppl } = await sb.from('profiles').select('id,name,avatar_url').in('id', ids).limit(30);
    box.innerHTML = `<div class="section-title">ابعت لـ</div><div class="list">${(ppl || []).map(u => `<button class="list-row" data-send-to="${u.id}">${avatar(u, 40)}<div class="grow" style="text-align:start"><div class="t">${esc(u.name)}</div></div>${icon('send')}</button>`).join('')}</div>`;
    $$('[data-send-to]', box).forEach(b => b.onclick = async () => {
      b.disabled = true;
      const { data: cid, error } = await sb.rpc('start_conversation', { peer: b.dataset.sendTo });
      if (error) { b.disabled = false; return toast('مش قادر أفتح المحادثة'); }
      const { error: e2 } = await sb.from('messages').insert({ conversation_id: cid, sender_id: S.me.id, body: 'شوف المنشور ده على صحبة:\n' + url });
      if (e2) { b.disabled = false; return toast('الرسالة مش راضية تتبعت'); }
      closeSheet(); toast('اتبعت في رسالة');
      nav('#/chat/' + cid);
    });
  };
}

async function deletePost(postId) {
  openSheet(`<h3>حذف المنشور؟</h3><p class="muted small">المنشور والتعليقات هيتشالوا خلاص.</p>
    <div class="row" style="gap:8px;margin-top:14px"><button class="btn grow" data-x="cancel">إلغاء</button><button class="btn btn-danger grow" data-x="ok">حذف</button></div>`);
  $('#sheet').querySelector('[data-x=cancel]').onclick = closeSheet;
  $('#sheet').querySelector('[data-x=ok]').onclick = async () => {
    closeSheet();
    const { error } = await sb.from('posts').delete().eq('id', postId);
    if (error) return toast('مش قادر أحذف المنشور');
    $$(`[data-post="${postId}"]`).forEach(n => n.remove());
    toast('اتحذف');
  };
}

/* ---------- screens: auth ---------- */
async function screenAuth() {
  const v = $('#view');
  const mode = S.authMode;
  v.innerHTML = `<div class="auth-wrap">
    <div class="auth-hero">
      <div class="auth-logo">S</div>
      <h1 class="auth-title">صحبة</h1>
      <div class="auth-sub">شارك لحظاتك، كلّم أصحابك، واعمل جروبات</div>
    </div>
    <div class="auth-card">
      <div class="seg">
        <button data-mode="login" class="${mode === 'login' ? 'on' : ''}">تسجيل الدخول</button>
        <button data-mode="signup" class="${mode === 'signup' ? 'on' : ''}">حساب جديد</button>
      </div>
      <form id="auth-form" novalidate>
        ${mode === 'signup' ? `<div class="field"><label>الاسم</label><input class="input" id="f-name" placeholder="اسمك زي ما تحب يظهر" autocomplete="name"></div>` : ''}
        <div class="field"><label>رقم الموبايل</label><input class="input" id="f-phone" inputmode="tel" placeholder="01xxxxxxxxx" autocomplete="tel"></div>
        <div class="field"><label>كلمة السر</label><input class="input" id="f-pass" type="password" placeholder="6 حروف على الأقل" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}"></div>
        <div class="err" id="auth-err"></div>
        <button class="btn btn-primary btn-block" id="auth-go" type="submit">${mode === 'signup' ? 'إنشاء الحساب' : 'دخول'}</button>
      </form>
      <div class="center small muted" style="margin-top:12px">
        ${mode === 'signup' ? 'بتسجيلك أنت موافق إن ده حساب شخصي بسيط للتجربة.' : 'نسيت كلمة السر؟ كلّم الدعم من داخل التطبيق.'}
      </div>
    </div>
  </div>`;
  $$('[data-mode]', v).forEach(b => b.onclick = () => { S.authMode = b.dataset.mode; screenAuth(); });
  $('#auth-form').onsubmit = async (e) => {
    e.preventDefault();
    const phone = normPhone($('#f-phone').value);
    const pass = $('#f-pass').value;
    const name = mode === 'signup' ? $('#f-name').value.trim() : '';
    const err = $('#auth-err'); const go = $('#auth-go');
    err.textContent = '';
    if (phone.length < 11) return err.textContent = 'اكتب رقم موبايل صحيح.';
    if (pass.length < 6) return err.textContent = 'كلمة السر 6 حروف على الأقل.';
    if (mode === 'signup' && name.length < 2) return err.textContent = 'اكتب اسمك.';
    go.disabled = true; go.textContent = 'لحظة...';
    try {
      if (mode === 'signup') await doSignup(name, phone, pass);
      else await doLogin(phone, pass);
      startPollers();
      nav(S.afterAuth || '#/feed');
      S.afterAuth = null;
    } catch (ex) {
      err.textContent = ex.message || 'حصل خطأ';
      go.disabled = false; go.textContent = mode === 'signup' ? 'إنشاء الحساب' : 'دخول';
    }
  };
}

/* ---------- screens: feed ---------- */
async function screenFeed() {
  setAppbar('', `<span class="brand-dot">S</span><span>صحبة</span>`,
    `<button class="icon-btn" data-act="compose" aria-label="منشور جديد">${icon('plus')}</button>
     <button class="icon-btn" id="hdr-search" aria-label="بحث">${icon('search')}</button>
     ${msgBtn()}`);
  const v = $('#view');
  v.innerHTML = `<div class="card pad search-card"><div class="search-wrap">${icon('search')}<input id="feed-search" placeholder="دوّر على شخص أو منشور" autocomplete="off" enterkeyhint="search"></div></div>
    <div id="search-results" hidden></div>
    <div id="feed-main">
      ${storiesHTML()}
      ${composerHTML('في إيه في دماغك؟', null)}
      <div id="install-slot"></div>
      <div class="section-title">آخر الأخبار</div>
      <div id="feed-list">${'<div class="skel"></div>'.repeat(3)}</div>
      <div id="feed-more" class="center" style="padding:14px"></div>
    </div>`;
  bindComposer(v, null);
  const list = $('#feed-list');
  bindPostList(list);
  bindPostList($('#search-results'));
  let st;
  $('#feed-search').addEventListener('input', (e) => { clearTimeout(st); st = setTimeout(() => runSearch(e.target.value.trim()), 320); });
  S.feed = []; S.feedDone = false; S.feedCursor = null;
  await loadFeed();
  bindStories();
  loadStories();
  const hs = $('#hdr-search'); if (hs) hs.onclick = () => { const i = $('#feed-search'); if (i) { window.scrollTo({ top: 0, behavior: 'smooth' }); i.focus(); } };
  paintInstall();
  const more = new IntersectionObserver((ents) => { if (ents[0].isIntersecting) loadFeed(); }, { rootMargin: '400px' });
  more.observe($('#feed-more'));
  window.addEventListener('hashchange', () => more.disconnect(), { once: true });
  $$('[data-act=me]').forEach(b => b.onclick = () => nav('#/me'));
}

async function runSearch(q) {
  const box = $('#search-results'), main = $('#feed-main');
  if (!box) return;
  if (!q || q.length < 2) { box.hidden = true; box.innerHTML = ''; if (main) main.hidden = false; return; }
  box.hidden = false; if (main) main.hidden = true;
  box.innerHTML = '<div class="skel" style="height:70px"></div><div class="skel" style="height:70px"></div>';
  const [{ data: ppl }, { data: posts }] = await Promise.all([
    sb.from('profiles').select('id,name,bio,avatar_url').neq('id', S.me.id).ilike('name', `%${q}%`).limit(10),
    sb.from('posts').select(POST_SELECT).ilike('body', `%${q}%`).order('created_at', { ascending: false }).limit(20)
  ]);
  await loadReactions((posts || []).map(p => p.id));
  const people = ppl || [], plist = posts || [];
  if (!people.length && !plist.length) { box.innerHTML = emptyState('search', 'مفيش نتايج', 'جرّب كلمة تانية'); return; }
  box.innerHTML = `${people.length ? `<div class="section-title">أشخاص</div><div class="list">${people.map(u => `<a class="list-row" href="#/u/${u.id}">${avatar(u, 44)}<div class="grow"><div class="t">${esc(u.name)}</div><div class="s">${esc(u.bio || '')}</div></div></a>`).join('')}</div>` : ''}
    ${plist.length ? `<div class="section-title">منشورات</div>${plist.map(p => postHTML(p)).join('')}` : ''}`;
}

async function loadFeed() {
  if (S.loadingFeed || S.feedDone) return;
  S.loadingFeed = true;
  let q = sb.from('posts').select(POST_SELECT).order('created_at', { ascending: false }).limit(12);
  if (S.feedCursor) q = q.lt('created_at', S.feedCursor);
  const { data, error } = await q;
  S.loadingFeed = false;
  const list = $('#feed-list');
  if (!list) return;
  if (error) { list.innerHTML = emptyState('home', 'تعذر تحميل المنشورات', 'اتأكد من الاتصال وجرّب تاني'); return; }
  if (!data.length) { S.feedDone = true; if (!S.feed.length) list.innerHTML = emptyState('edit', 'لسه مفيش منشورات', 'ابدأ أنت بأول منشور'); $('#feed-more').innerHTML = ''; return; }
  await loadReactions(data.map(p => p.id));
  if (!S.feed.length) list.innerHTML = '';
  list.insertAdjacentHTML('beforeend', data.map(p => postHTML(p)).join(''));
  S.feed.push(...data);
  S.feedCursor = data[data.length - 1].created_at;
  if (data.length < 12) { S.feedDone = true; $('#feed-more').innerHTML = '<span class="small muted">وصلت لآخر المنشورات</span>'; }
}

/* ---------- composer ---------- */
function composerHTML(placeholder, groupId) {
  return `<div class="card pad" data-composer="${groupId || ''}">
    <div class="composer">
      ${avatar(S.me, 40)}
      <textarea data-body rows="1" placeholder="${esc(placeholder)}"></textarea>
    </div>
    <div data-preview></div>
    <div class="composer-actions">
      <div class="row" style="gap:2px">
        <button class="chip" data-pick="img">${icon('image')}<span>صورة</span></button>
        <button class="chip" data-pick="vid">${icon('video')}<span>فيديو</span></button>
        <button class="chip" data-pick="reel">${icon('play')}<span>ريل</span></button>
      </div>
      <button class="btn btn-primary btn-sm" data-send>نشر</button>
    </div>
    <input type="file" accept="image/*" data-file="img" class="hidden">
    <input type="file" accept="video/*" data-file="vid" class="hidden">
    <input type="file" accept="video/*" data-file="reel" class="hidden">
  </div>`;
}

function bindComposer(root, groupId) {
  const box = root.querySelector('[data-composer]');
  if (!box) return;
  const ta = box.querySelector('[data-body]');
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(180, ta.scrollHeight) + 'px'; });
  box.querySelector('[data-pick=img]').onclick = () => box.querySelector('[data-file=img]').click();
  box.querySelector('[data-pick=vid]').onclick = () => box.querySelector('[data-file=vid]').click();
  box.querySelector('[data-file=img]').onchange = (e) => pickFile(e.target.files[0], 'img', box);
  box.querySelector('[data-file=vid]').onchange = (e) => pickFile(e.target.files[0], 'vid', box);
  box.querySelector('[data-pick=reel]').onclick = () => box.querySelector('[data-file=reel]').click();
  box.querySelector('[data-file=reel]').onchange = (e) => pickFile(e.target.files[0], 'reel', box);
  box.querySelector('[data-send]').onclick = () => submitPost(box, groupId);
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submitPost(box, groupId); });
}

function pickFile(file, kind, box) {
  S.pendingKind = kind;
  if (!file) return;
  const max = kind === 'img' ? 6 * 1024 * 1024 : 45 * 1024 * 1024;
  if (file.size > max) return toast(kind === 'img' ? 'الصورة كبيرة، الحد 6 ميجا' : 'الفيديو كبير، الحد 45 ميجا');
  if (S.pending && S.pending.previewUrl) URL.revokeObjectURL(S.pending.previewUrl);
  S.pending = { file, kind, previewUrl: URL.createObjectURL(file) };
  const prev = box.querySelector('[data-preview]');
  prev.innerHTML = `<div class="preview">${kind === 'img'
    ? `<img src="${S.pending.previewUrl}" alt="">`
    : `<video src="${S.pending.previewUrl}" controls playsinline></video>`}
    <button class="x" data-clear>×</button></div>`;
  prev.querySelector('[data-clear]').onclick = () => { clearPending(); prev.innerHTML = ''; };
}
function clearPending() {
  if (S.pending && S.pending.previewUrl) URL.revokeObjectURL(S.pending.previewUrl);
  S.pending = null;
}

async function uploadPending() {
  if (!S.pending) return {};
  const { file, kind } = S.pending;
  const ext = (file.name.split('.').pop() || (kind === 'img' ? 'jpg' : 'mp4')).toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  const path = `${S.me.id}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const { error } = await sb.storage.from('social').upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw new Error('الرفع فشل');
  const { data } = sb.storage.from('social').getPublicUrl(path);
  return kind === 'img' ? { image_url: data.publicUrl } : kind === 'reel' ? { video_url: data.publicUrl, is_reel: true } : { video_url: data.publicUrl };
}

async function submitPost(box, groupId) {
  const ta = box.querySelector('[data-body]');
  const body = ta.value.trim();
  if (!body && !S.pending) return toast('اكتب حاجة أو اختار صورة/فيديو');
  const btn = box.querySelector('[data-send]');
  btn.disabled = true; btn.textContent = S.pending ? 'جاري الرفع...' : 'جاري النشر...';
  try {
    const media = await uploadPending();
    const { error } = await sb.from('posts').insert({ author_id: S.me.id, body, group_id: groupId || null, ...media });
    if (error) throw error;
    ta.value = ''; ta.style.height = 'auto'; clearPending();
    box.querySelector('[data-preview]').innerHTML = '';
    toast('اتنشر');
    if (groupId) { await screenGroup(groupId); }
    else if (S.pendingKind === 'reel' || media.is_reel) { nav('#/reels'); }
    else { await screenFeed(); }
  } catch (e) {
    toast(e.message === 'الرفع فشل' ? 'الملف مش راضي يرفع، جرّب ملف أصغر' : 'النشر فشل، جرّب تاني');
    btn.disabled = false; btn.textContent = 'نشر';
  }
}

/* ---------- screens: single post ---------- */
async function screenPost(id) {
  setAppbar('المنشور', backBtn('#/feed'), themeBtn());
  const v = $('#view');
  v.innerHTML = '<div class="skel" style="height:180px"></div>';
  const { data: p, error } = await sb.from('posts').select(POST_SELECT).eq('id', id).maybeSingle();
  if (error || !p) { v.innerHTML = emptyState('comment', 'المنشور مش موجود', 'يمكن صاحبه حذفه'); return; }
  await loadReactions([p.id]);
  v.innerHTML = `${postHTML(p)}
    <div class="section-title">التعليقات</div>
    <div class="card" id="comments">${'<div class="skel" style="height:60px;margin:8px"></div>'}</div>
    <div class="comment-input"><input id="c-input" placeholder="اكتب تعليق..."><button class="send-btn" id="c-send">${icon('send')}</button></div>`;
  bindPostList(v);
  await loadComments(id);
  const send = async () => {
    const inp = $('#c-input'); const body = inp.value.trim(); if (!body) return;
    inp.value = '';
    const { error } = await sb.from('comments').insert({ post_id: id, author_id: S.me.id, body });
    if (error) return toast('التعليق مش راضي ينزل');
    await loadComments(id);
  };
  $('#c-send').onclick = send;
  $('#c-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
}

async function loadComments(postId) {
  const { data } = await sb.from('comments').select('id,body,created_at,author:profiles(id,name,avatar_url)').eq('post_id', postId).order('created_at');
  const box = $('#comments'); if (!box) return;
  if (!data || !data.length) { box.innerHTML = '<div class="empty" style="padding:26px"><div class="small">كن أول واحد يعلّق</div></div>'; return; }
  box.innerHTML = data.map(c => `<div class="comment">
      <a href="#/u/${c.author.id}">${avatar(c.author, 34)}</a>
      <div class="bubble"><div class="n">${esc(c.author.name)} <span class="time">· ${timeAgo(c.created_at)}</span></div><div class="t">${esc(c.body)}</div></div>
    </div>`).join('');
}

/* ---------- screens: profile ---------- */
async function screenProfile(id) {
  const v = $('#view');
  v.innerHTML = '<div class="skel" style="height:220px"></div>';
  const { data: p } = await sb.from('profiles').select('id,name,bio,avatar_url,created_at').eq('id', id).maybeSingle();
  if (!p) { setAppbar('البروفايل', backBtn('#/feed')); v.innerHTML = emptyState('user', 'المستخدم مش موجود'); return; }
  const mine = p.id === S.me.id;
  setAppbar(esc(p.name), backBtn('#/feed'), `${themeBtn()}${mine ? `<button class="icon-btn" data-act="settings" aria-label="إعدادات">${icon('edit')}</button>` : ''}`);
  const { data: st } = await sb.rpc('profile_stats', { uid: p.id });
  const stats = (st && st[0]) || { followers: 0, following: 0, posts: 0, is_following: false };
  const { data: posts } = await sb.from('posts').select(POST_SELECT).eq('author_id', p.id).order('created_at', { ascending: false }).limit(30);
  await loadReactions((posts || []).map(x => x.id));
  v.innerHTML = `<div class="card" style="overflow:hidden">
      <div class="profile-cover"></div>
      <div class="profile-top">
        ${avatar(p, 96)}
        <h2 class="profile-name">${esc(p.name)}</h2>
        ${p.bio ? `<div class="profile-bio">${esc(p.bio)}</div>` : ''}
        <div class="stats">
          <div class="stat"><b>${stats.posts}</b><span>منشور</span></div>
          <div class="stat"><b id="st-followers">${stats.followers}</b><span>متابع</span></div>
          <div class="stat"><b>${stats.following}</b><span>يتابع</span></div>
        </div>
        <div class="profile-actions">
          ${mine
      ? `<button class="btn btn-primary" data-act="edit">تعديل البروفايل</button><button class="btn btn-ghost" data-act="theme">${icon(S.theme === 'dark' ? 'sun' : 'moon')}<span>${S.theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}</span></button>${isStandalone() ? '' : `<button class="btn btn-ghost" id="install-btn">${icon('plus')}<span>ثبّت التطبيق</span></button>`}<button class="btn btn-ghost" data-act="logout">${icon('logout')}<span>خروج</span></button>`
      : `<button class="btn ${stats.is_following ? 'btn-ghost' : 'btn-primary'}" id="follow-btn">${stats.is_following ? 'إلغاء المتابعة' : 'متابعة'}</button>
               <button class="btn btn-msg" id="msg-btn">${icon('chat')}<span>رسالة</span></button>`}
        </div>
      </div>
    </div>
    <div class="section-title">منشورات ${esc(p.name)}</div>
    <div id="profile-posts">${(posts && posts.length) ? posts.map(x => postHTML(x)).join('') : emptyState('edit', 'مفيش منشورات لسه')}</div>`;
  bindPostList(v);
  $$('[data-act=edit]').forEach(b => b.onclick = () => nav('#/edit'));
  $$('[data-act=logout]').forEach(b => b.onclick = logout);
  $$('[data-act=settings]').forEach(b => b.onclick = () => nav('#/settings'));
  const fb = $('#follow-btn');
  if (fb) fb.onclick = async () => {
    const following = fb.textContent.trim() === 'إلغاء المتابعة';
    fb.disabled = true;
    let res;
    if (following) res = await sb.from('follows').delete().eq('follower_id', S.me.id).eq('following_id', p.id);
    else res = await sb.from('follows').insert({ follower_id: S.me.id, following_id: p.id });
    fb.disabled = false;
    if (res.error) return toast('مش قادر أعمل ده دلوقتي');
    fb.textContent = following ? 'متابعة' : 'إلغاء المتابعة';
    fb.className = 'btn ' + (following ? 'btn-primary' : 'btn-ghost');
    const fEl = $('#st-followers'); fEl.textContent = Math.max(0, (parseInt(fEl.textContent, 10) || 0) + (following ? -1 : 1));
  };
  paintInstall();
  $$('#view [data-act=theme]').forEach((b) => b.onclick = () => toggleTheme());
  const ib = $('#install-btn');
  if (ib) ib.onclick = () => doInstall();
  const mb = $('#msg-btn');
  if (mb) mb.onclick = async () => {
    mb.disabled = true;
    const { data: cid, error } = await sb.rpc('start_conversation', { peer: p.id });
    mb.disabled = false;
    if (error) return toast('مش قادر أفتح المحادثة');
    nav('#/chat/' + cid);
  };
}

/* ---------- screens: edit profile ---------- */
async function screenEdit() {
  setAppbar('تعديل البروفايل', backBtn('#/me'), '');
  const v = $('#view');
  v.innerHTML = `<div class="card pad">
    <div class="center" style="margin-bottom:16px">
      <div style="position:relative;display:inline-block">
        <span id="av-holder">${avatar(S.me, 96)}</span>
        <button class="btn btn-sm" id="pick-av" style="position:absolute;bottom:-6px;left:-6px;border-radius:50%;width:36px;height:36px;padding:0">${icon('camera')}</button>
      </div>
    </div>
    <div class="field"><label>الاسم</label><input class="input" id="e-name" value="${esc(S.me.name)}"></div>
    <div class="field"><label>نبذة عنك</label><textarea class="input" id="e-bio" rows="3" placeholder="اكتب حاجة عن نفسك">${esc(S.me.bio || '')}</textarea></div>
    <div class="err" id="e-err"></div>
    <button class="btn btn-primary btn-block" id="e-save">حفظ</button>
    <button class="btn btn-block btn-danger" id="e-out" style="margin-top:10px">${icon('logout')}<span>تسجيل الخروج</span></button>
    <input type="file" accept="image/*" id="av-file" class="hidden">
  </div>`;
  $('#pick-av').onclick = () => $('#av-file').click();
  $('#av-file').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 6 * 1024 * 1024) return toast('الصورة كبيرة، الحد 6 ميجا');
    toast('جاري رفع الصورة...');
    const old = S.pending; S.pending = { file: f, kind: 'img', previewUrl: URL.createObjectURL(f) };
    try {
      const media = await uploadPending();
      const { error } = await sb.from('profiles').update({ avatar_url: media.image_url }).eq('id', S.me.id);
      if (error) throw error;
      S.me.avatar_url = media.image_url;
      $('#av-holder').innerHTML = avatar(S.me, 96);
      toast('اتحدثت الصورة');
    } catch { toast('الرفع فشل، جرّب صورة أصغر'); }
    S.pending = old;
  };
  $('#e-save').onclick = async () => {
    const name = $('#e-name').value.trim();
    const bio = $('#e-bio').value.trim();
    if (name.length < 2) return $('#e-err').textContent = 'اكتب اسمك.';
    const { error } = await sb.from('profiles').update({ name, bio }).eq('id', S.me.id);
    if (error) return $('#e-err').textContent = 'الحفظ فشل، جرّب تاني.';
    S.me.name = name; S.me.bio = bio;
    toast('اتحفظ');
    nav('#/me');
  };
  $('#e-out').onclick = logout;
}

/* ---------- screens: people ---------- */
async function screenPeople() {
  setAppbar('الأصدقاء', '', themeBtn());
  const v = $('#view');
  v.innerHTML = `<div class="card pad" style="margin-bottom:12px">
      <div class="row"><div class="grow" style="position:relative">
        <input class="input" id="p-search" placeholder="دوّر على حد بالاسم" style="padding-right:42px">
        <span style="position:absolute;right:14px;top:13px;color:var(--muted)">${icon('search')}</span>
      </div></div>
    </div>
    <div class="section-title">ناس تعرفهم</div>
    <div id="people-list">${'<div class="skel" style="height:64px"></div>'.repeat(3)}</div>`;
  const { data: fol } = await sb.from('follows').select('following_id').eq('follower_id', S.me.id);
  const following = new Set((fol || []).map(x => x.following_id));
  const draw = async (q = '') => {
    let query = sb.from('profiles').select('id,name,bio,avatar_url').neq('id', S.me.id).order('created_at', { ascending: false }).limit(40);
    if (q) query = query.ilike('name', `%${q}%`);
    const { data } = await query;
    const box = $('#people-list'); if (!box) return;
    if (!data || !data.length) { box.innerHTML = emptyState('search', 'مفيش نتايج', q ? 'جرّب اسم تاني' : 'لسه مفيش مستخدمين تانيين'); return; }
    box.innerHTML = `<div class="list">${data.map(u => `<div class="list-row">
        <a href="#/u/${u.id}">${avatar(u, 48)}</a>
        <div class="grow"><a href="#/u/${u.id}"><div class="t">${esc(u.name)}</div></a><div class="s">${esc(u.bio || '')}</div></div>
        <button class="btn btn-sm ${following.has(u.id) ? 'btn-ghost' : 'btn-primary'}" data-follow="${u.id}">${following.has(u.id) ? 'متابع' : 'متابعة'}</button>
      </div>`).join('')}</div>`;
    $$('[data-follow]', box).forEach(b => b.onclick = async () => {
      const uid = b.dataset.follow; const isF = following.has(uid);
      b.disabled = true;
      const res = isF
        ? await sb.from('follows').delete().eq('follower_id', S.me.id).eq('following_id', uid)
        : await sb.from('follows').insert({ follower_id: S.me.id, following_id: uid });
      b.disabled = false;
      if (res.error) return toast('مش قادر أعمل ده دلوقتي');
      if (isF) following.delete(uid); else following.add(uid);
      b.textContent = isF ? 'متابعة' : 'متابع';
      b.className = 'btn btn-sm ' + (isF ? 'btn-primary' : 'btn-ghost');
    });
  };
  await draw();
  let t;
  $('#p-search').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => draw(e.target.value.trim()), 320); });
}

/* ---------- screens: groups ---------- */
async function screenGroups() {
  setAppbar('المجموعات', '', `${themeBtn()}<button class="icon-btn" data-act="newgroup" aria-label="مجموعة جديدة">${icon('plus')}</button>`);
  const v = $('#view');
  v.innerHTML = `<div id="groups-list">${'<div class="skel" style="height:80px"></div>'.repeat(2)}</div>`;
  $$('[data-act=newgroup]').forEach(b => b.onclick = newGroupSheet);
  const [{ data: groups }, { data: mine }] = await Promise.all([
    sb.from('groups').select('id,name,description,created_at,members:group_members(count)').order('created_at', { ascending: false }).limit(50),
    sb.from('group_members').select('group_id').eq('user_id', S.me.id)
  ]);
  const joined = new Set((mine || []).map(x => x.group_id));
  const box = $('#groups-list'); if (!box) return;
  if (!groups || !groups.length) { box.innerHTML = emptyState('group', 'مفيش مجموعات لسه', 'اعمل أول مجموعة وابدأ'); return; }
  box.innerHTML = groups.map(g => {
    const n = (g.members && g.members[0] && g.members[0].count) || 0;
    return `<a class="group-card" href="#/g/${g.id}">
      <span class="group-icon">${esc(initials(g.name))}</span>
      <div class="grow"><div class="t" style="font-weight:700">${esc(g.name)}</div>
        <div class="s small muted ellipsis">${esc(g.description || '')}</div>
        <div class="tiny muted" style="margin-top:2px">${n} عضو${joined.has(g.id) ? ' · عضو' : ''}</div></div>
    </a>`;
  }).join('');
}

function newGroupSheet() {
  openSheet(`<h3>مجموعة جديدة</h3>
    <div class="field"><label>اسم المجموعة</label><input class="input" id="ng-name" placeholder="مثلاً: أصحاب الجامعة"></div>
    <div class="field"><label>وصف</label><textarea class="input" id="ng-desc" rows="2" placeholder="المجموعة دي عن إيه؟"></textarea></div>
    <div class="err" id="ng-err"></div>
    <button class="btn btn-primary btn-block" id="ng-go">إنشاء</button>`);
  $('#ng-go').onclick = async () => {
    const name = $('#ng-name').value.trim(), description = $('#ng-desc').value.trim();
    if (name.length < 2) return $('#ng-err').textContent = 'اكتب اسم المجموعة.';
    $('#ng-go').disabled = true;
    const { data, error } = await sb.from('groups').insert({ name, description, owner_id: S.me.id }).select('id').single();
    if (error) { $('#ng-go').disabled = false; return $('#ng-err').textContent = 'الإنشاء فشل، جرّب تاني.'; }
    closeSheet(); toast('اتعملت المجموعة'); nav('#/g/' + data.id);
  };
}

async function screenGroup(id) {
  const v = $('#view');
  v.innerHTML = '<div class="skel" style="height:150px"></div>';
  const { data: g } = await sb.from('groups').select('id,name,description,owner_id,created_at,members:group_members(count)').eq('id', id).maybeSingle();
  if (!g) { setAppbar('المجموعة', backBtn('#/groups')); v.innerHTML = emptyState('group', 'المجموعة مش موجودة'); return; }
  setAppbar(esc(g.name), backBtn('#/groups'), themeBtn());
  const { data: mem } = await sb.from('group_members').select('user_id').eq('group_id', id).eq('user_id', S.me.id).maybeSingle();
  const isMember = !!mem;
  const n = (g.members && g.members[0] && g.members[0].count) || 0;
  const { data: posts } = await sb.from('posts').select(POST_SELECT).eq('group_id', id).order('created_at', { ascending: false }).limit(30);
  await loadReactions((posts || []).map(x => x.id));
  v.innerHTML = `<div class="group-hero">
      <h2>${esc(g.name)}</h2>
      <p>${esc(g.description || 'مجموعة على صحبة')}</p>
      <div class="row" style="margin-top:10px;font-size:12.5px;opacity:.85">${icon('users')}<span>${n} عضو</span></div>
      <button class="btn" id="join-btn">${isMember ? 'خروج من المجموعة' : 'انضم للمجموعة'}</button>
    </div>
    <div style="height:14px"></div>
    ${isMember ? composerHTML('اكتب حاجة للمجموعة...', id) : ''}
    <div id="group-posts">${(posts && posts.length) ? posts.map(x => postHTML(x)).join('') : emptyState('group', 'لسه مفيش منشورات', isMember ? 'ابدأ أنت' : 'انضم وابدأ النقاش')}</div>`;
  bindPostList(v);
  if (isMember) bindComposer(v, id);
  $('#join-btn').onclick = async () => {
    const btn = $('#join-btn'); btn.disabled = true;
    const res = isMember
      ? await sb.from('group_members').delete().eq('group_id', id).eq('user_id', S.me.id)
      : await sb.from('group_members').insert({ group_id: id, user_id: S.me.id });
    btn.disabled = false;
    if (res.error) return toast('مش قادر أعمل ده دلوقتي');
    toast(isMember ? 'خرجت من المجموعة' : 'انضميت');
    screenGroup(id);
  };
}

/* ---------- screens: reels ---------- */
function reelHTML(p) {
  const cnt = (arr) => (arr && arr[0] && typeof arr[0].count === 'number') ? arr[0].count : 0;
  const st = RX[p.id];
  return `<div class="reel" data-post="${p.id}">
    <video src="${esc(p.video_url)}" playsinline loop muted preload="metadata"></video>
    <div class="reel-grad"></div>
    <div class="reel-side">
      <button class="reel-btn ${st && st.mine ? 'on' : ''}" data-react="${p.id}">${rxButtonHTML(p.id)}</button>
      <button class="reel-btn" data-open="${p.id}">${icon('comment')}<span>${cnt(p.comments) || 'تعليق'}</span></button>
      <button class="reel-btn" data-share="${p.id}">${icon('send')}<span>مشاركة</span></button>
    </div>
    <div class="reel-info">
      <a class="reel-author" href="#/u/${p.author.id}">${avatar(p.author, 36)}<b>${esc(p.author.name)}</b></a>
      ${p.body ? `<div class="reel-cap">${esc(p.body)}</div>` : ''}
      <div class="reel-time">${timeAgo(p.created_at)}</div>
    </div>
  </div>`;
}
async function screenReels() {
  setAppbar('', `<span class="brand-dot">S</span><span>الريلز</span>`, `<button class="icon-btn" data-act="compose" aria-label="ريل جديد">${icon('plus')}</button>`);
  const v = $('#view');
  v.innerHTML = '<div class="reels"><div class="reel skel"></div></div>';
  const { data } = await sb.from('posts').select(POST_SELECT).eq('is_reel', true).not('video_url', 'is', null)
    .order('created_at', { ascending: false }).limit(30);
  await loadReactions((data || []).map((x) => x.id));
  if (!data || !data.length) {
    v.innerHTML = emptyState('video', 'مفيش ريلز لسه', 'اعمل أول ريل من زر + فوق، أو من صندوق المنشور واختار "ريل"');
    return;
  }
  v.innerHTML = `<div class="reels" id="reels">${data.map(reelHTML).join('')}</div>`;
  bindPostList(v);
  const items = $$('.reel', v);
  const io = new IntersectionObserver((ents) => {
    ents.forEach((en) => {
      const vid = en.target.querySelector('video');
      if (!vid) return;
      if (en.isIntersecting && en.intersectionRatio > 0.6) { vid.play().catch(() => { }); }
      else { vid.pause(); }
    });
  }, { threshold: [0, 0.6, 1] });
  items.forEach((n) => io.observe(n));
  window.addEventListener('hashchange', () => io.disconnect(), { once: true });
  items.forEach((n) => {
    const vid = n.querySelector('video');
    if (vid) vid.onclick = () => { vid.muted = !vid.muted; if (vid.muted) vid.play().catch(() => { }); };
  });
}

/* ---------- screens: messages ---------- */
async function screenMessages() {
  setAppbar('الرسائل', '', themeBtn());
  const v = $('#view');
  v.innerHTML = '<div class="skel" style="height:64px"></div><div class="skel" style="height:64px"></div>';
  const { data, error } = await sb.rpc('my_conversations');
  if (error) { v.innerHTML = emptyState('chat', 'تعذر تحميل المحادثات'); return; }
  if (!data || !data.length) { v.innerHTML = emptyState('chat', 'مفيش محادثات', 'افتح بروفايل أي حد واضغط "رسالة"'); return; }
  v.innerHTML = `<div class="list">${data.map(c => `<a class="list-row ${c.unread ? 'unread' : ''}" href="#/chat/${c.conversation_id}">
      ${avatar({ id: c.peer_id, name: c.peer_name, avatar_url: c.peer_avatar }, 48)}
      <div class="grow"><div class="t">${esc(c.peer_name)}</div><div class="s">${esc(c.last_message || 'ابدأ الكلام')}</div></div>
      <div class="center" style="gap:6px;align-items:flex-end"><span class="time">${timeAgo(c.last_at)}</span>${c.unread ? `<span class="count-pill">${c.unread}</span>` : ''}</div>
    </a>`).join('')}</div>`;
}

async function screenChat(cid) {
  const v = $('#view');
  v.innerHTML = '<div class="skel" style="height:300px"></div>';
  const { data: list } = await sb.rpc('my_conversations');
  const conv = (list || []).find(c => c.conversation_id === cid);
  if (!conv) { setAppbar('المحادثة', backBtn('#/messages')); v.innerHTML = emptyState('chat', 'المحادثة مش موجودة'); return; }
  setAppbar(`${avatar({ id: conv.peer_id, name: conv.peer_name, avatar_url: conv.peer_avatar }, 34)}<a href="#/u/${conv.peer_id}" class="ellipsis">${esc(conv.peer_name)}</a>`, backBtn('#/messages'), themeBtn());
  v.innerHTML = `<div class="chat-screen">
      <div class="chat-body" id="chat-body"></div>
      <div class="chat-input"><input id="m-input" placeholder="اكتب رسالة..."><button class="send-btn" id="m-send">${icon('send')}</button></div>
    </div>`;
  await loadMessages(cid, true);
  sb.rpc('mark_conversation_read', { cid }).then(refreshBadges);
  const send = async () => {
    const inp = $('#m-input'); const body = inp.value.trim(); if (!body) return;
    inp.value = '';
    const { error } = await sb.from('messages').insert({ conversation_id: cid, sender_id: S.me.id, body });
    if (error) return toast('الرسالة مش راضية تتبعت');
    await loadMessages(cid, true);
  };
  $('#m-send').onclick = send;
  $('#m-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
  stopChatPolling();
  S.chatTimer = setInterval(() => { if (route().name === 'chat' && route().arg === cid) loadMessages(cid, false); }, 4000);
}

let lastMsgId = null;
async function loadMessages(cid, forceScroll) {
  const { data } = await sb.from('messages').select('id,sender_id,body,created_at').eq('conversation_id', cid).order('created_at').limit(200);
  const body = $('#chat-body'); if (!body || !data) return;
  const atBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 80;
  body.innerHTML = data.map(m => `<div class="bubble-row ${m.sender_id === S.me.id ? 'me' : ''}">
      <div class="msg">${esc(m.body)}</div><span class="msg-time">${clock(m.created_at)}</span></div>`).join('')
    || '<div class="empty"><div class="small">ابدأ الكلام</div></div>';
  if (forceScroll || atBottom) body.scrollTop = body.scrollHeight;
  if (data.length && data[data.length - 1].id !== lastMsgId) {
    lastMsgId = data[data.length - 1].id;
    if (data[data.length - 1].sender_id !== S.me.id) sb.rpc('mark_conversation_read', { cid }).then(refreshBadges);
  }
}

/* ---------- screens: notifications ---------- */
function nTxt(n) {
  if (n.type === 'story_like') return rxOf(n.reaction || 'like').verb.replace('منشورك', 'ستوريك');
  if (n.type === 'like') return rxOf(n.reaction || 'like').verb;
  return ({
    comment: 'علّق على منشورك',
    follow: 'بدأ يتابعك',
    message: 'بعثلك رسالة',
    group_post: 'نشر في مجموعة'
  })[n.type] || 'تفاعل معاك';
}
function nIcon(n) {
  if (n.type === 'like' || n.type === 'story_like') return `<span class="n-rx">${rxOf(n.reaction || 'like').e}</span>`;
  const m = { comment: 'comment', follow: 'user', message: 'send', group_post: 'group' };
  return `<span class="n-ico">${icon(m[n.type] || 'bell')}</span>`;
}

async function screenNotifications() {
  setAppbar('الإشعارات', backBtn('#/feed'), themeBtn());
  const v = $('#view');
  v.innerHTML = '<div class="skel" style="height:64px"></div><div class="skel" style="height:64px"></div>';
  const { data } = await sb.from('notifications')
    .select('id,type,is_read,created_at,post_id,conversation_id,reaction,actor:profiles!notifications_actor_id_fkey(id,name,avatar_url)')
    .order('created_at', { ascending: false }).limit(60);
  if (!NPREFS) await loadNotifPrefs();
  const rows = (data || []).filter((n) => { const p = typeToPref(n.type); return !p || !NPREFS || NPREFS[p] !== false; });
  if (!rows.length) { v.innerHTML = emptyState('bell', 'مفيش إشعارات لسه', 'لما حد يعمل حاجة هتلاقيها هنا'); return; }
  const txt = { story_like: 'تفاعل على ستوريك', like: 'أعجب بمنشورك', comment: 'علّق على منشورك', follow: 'بدأ يتابعك', message: 'بعثلك رسالة', group_post: 'نشر في مجموعة' };
  const href = (n) => n.type === 'message' ? '#/chat/' + n.conversation_id : (n.post_id ? '#/post/' + n.post_id : '#/u/' + (n.actor && n.actor.id));
  v.innerHTML = `<div class="list">${rows.map(n => `<a class="list-row ${n.is_read ? '' : 'unread'}" href="${href(n)}">
      ${avatar(n.actor || { name: '?' }, 44)}
      <div class="grow"><div class="t">${esc((n.actor && n.actor.name) || 'حد')} <span class="muted" style="font-weight:400">${nTxt(n)}</span></div>
        <div class="s">${timeAgo(n.created_at)}</div></div>
      ${nIcon(n)}
    </a>`).join('')}</div>`;
  await sb.from('notifications').update({ is_read: true }).eq('user_id', S.me.id).eq('is_read', false);
  S.notifUnread = 0; refreshBadges();
}

/* ---------- screens: compose page ---------- */
async function screenCompose() {
  setAppbar('منشور جديد', backBtn('#/feed'), '');
  const v = $('#view');
  v.innerHTML = composerHTML('إيه اللي في دماغك؟', null);
  bindComposer(v, null);
  v.querySelector('[data-body]').focus();
}

/* ---------- screens: settings ---------- */
let NPREFS = null;
const typeToPref = (ty) => (ty === 'like' || ty === 'story_like') ? 'reactions' : ty === 'comment' ? 'comments' : ty === 'follow' ? 'follows' : ty === 'message' ? 'messages' : ty === 'group_post' ? 'group_posts' : null;
async function loadNotifPrefs() {
  if (!S.me) return;
  const { data } = await sb.from('notification_prefs').select('reactions,comments,follows,messages,group_posts').eq('user_id', S.me.id).maybeSingle();
  NPREFS = data || { reactions: true, comments: true, follows: true, messages: true, group_posts: true };
}
async function setNotifPref(k, val) {
  const base = NPREFS || { reactions: true, comments: true, follows: true, messages: true, group_posts: true };
  NPREFS = Object.assign({}, base, { [k]: val });
  const { error } = await sb.from('notification_prefs').upsert({ user_id: S.me.id, ...NPREFS });
  if (error) toast('مش قادر أحفظ الإعداد');
}
function myPhone() {
  const em = (S.session && S.session.user && S.session.user.email) || '';
  const m = em.match(/^p(\d+)@/);
  if (!m) return '';
  const n = m[1];
  return n.startsWith('20') ? '0' + n.slice(2) : n;
}
const segHTML = (name, val, opts) => `<div class="seg">${opts.map((o) => `<button class="seg-btn ${o.v === val ? 'on' : ''}" data-seg="${name}" data-val="${o.v}">${esc(o.t)}</button>`).join('')}</div>`;

async function screenSettings() {
  setAppbar(L('settings'), backBtn('#/me'), themeBtn());
  const v = $('#view');
  v.innerHTML = '<div class="skel" style="height:120px"></div>';
  await loadNotifPrefs();
  const prefs = NPREFS || {};
  const ph = myPhone();
  v.innerHTML = `
    <div class="card pad">
      <div class="set-h">${L('appearance')}</div>
      ${segHTML('appearance', S.appearance || 'system', [{ v: 'system', t: L('system') }, { v: 'light', t: L('light') }, { v: 'dark', t: L('dark') }])}
    </div>
    <div class="card pad">
      <div class="set-h">${L('language')}</div>
      ${segHTML('lang', S.lang || 'ar', [{ v: 'ar', t: 'العربية' }, { v: 'en', t: 'English' }])}
      <p class="muted small" style="margin:8px 0 0">${S.lang === 'en'
        ? 'English covers the bottom navigation and these settings. Feeds, chat, groups and the rest are still in Arabic.'
        : 'الإنجليزي بيغطي الشريط السفلي والإعدادات. الفيد والشات والمجموعات وباقي الشاشات لسه عربي.'}</p>
    </div>
    <div class="card">
      <div class="set-h" style="padding:14px 14px 4px">${L('account')}</div>
      <a class="set-row" href="#/edit"><span class="grow">${L('editProfile')}</span><span class="set-sub">${esc(S.me.name)}</span></a>
      <div class="set-row"><span class="grow">${L('phone')}</span><span class="set-sub" dir="ltr">${esc(ph || '—')}</span></div>
      <button class="set-row" id="set-pass"><span class="grow">${L('password')}</span><span class="set-sub">••••••</span></button>
      <button class="set-row danger" id="set-out"><span class="grow">${L('logout')}</span></button>
    </div>
    <div class="card">
      <div class="set-h" style="padding:14px 14px 4px">${L('notif')}</div>
      ${[['reactions', L('reactions')], ['comments', L('comments')], ['follows', L('follows')], ['messages', L('messages')], ['group_posts', L('groupPosts')]].map(([k, label]) => `
        <div class="set-row"><span class="grow">${label}</span><label class="sw"><input type="checkbox" data-pref="${k}" ${prefs[k] !== false ? 'checked' : ''}><i></i></label></div>`).join('')}
    </div>
    <div class="card pad">
      <div class="set-h">${L('privacy')}</div>
      <div class="set-row" style="padding:6px 0"><span class="grow">حساب خاص</span><span class="set-sub">مش في التحديث ده</span></div>
      <p class="muted small" style="margin:4px 0 0">الحساب الخاص محتاج موافقة على كل متابعة، وده لسه متبناش.</p>
    </div>
    <div class="card pad center">
      <div class="brand-dot" style="width:46px;height:46px;font-size:22px;margin:0 auto 8px">S</div>
      <b>صحبة</b>
      <div class="muted small">${L('version')} ${APP_VERSION}</div>
      ${isStandalone()
        ? '<p class="muted small" style="margin-top:10px">التطبيق مثبت على جهازك</p>'
        : `<button class="btn btn-primary btn-block" id="set-install" style="margin-top:12px">${icon('plus')}<span>${L('install')}</span></button>`}
    </div>`;

  $$('[data-seg=appearance]').forEach((b) => b.onclick = () => setAppearance(b.dataset.val));
  $$('[data-seg=lang]').forEach((b) => b.onclick = () => setLang(b.dataset.val));
  $$('[data-pref]').forEach((c) => c.onchange = () => setNotifPref(c.dataset.pref, c.checked));
  const ib = $('#set-install');
  if (ib) ib.onclick = () => doInstall();
  $('#set-out').onclick = logout;
  $('#set-pass').onclick = () => {
    openSheet(`<h3>${L('password')}</h3>
      <div class="field"><label>كلمة المرور الجديدة</label><input class="input" id="np1" type="password" autocomplete="new-password" placeholder="٦ حروف على الأقل"></div>
      <div class="field"><label>تأكيد كلمة المرور</label><input class="input" id="np2" type="password" autocomplete="new-password"></div>
      <div class="err" id="np-err"></div>
      <button class="btn btn-primary btn-block" id="np-save">حفظ</button>`);
    $('#np-save').onclick = async () => {
      const a = $('#np1').value, b = $('#np2').value;
      if (a.length < 6) { $('#np-err').textContent = 'كلمة المرور لازم ٦ حروف على الأقل'; return; }
      if (a !== b) { $('#np-err').textContent = 'الكلمتين مش زي بعض'; return; }
      $('#np-save').disabled = true;
      const { error } = await sb.auth.updateUser({ password: a });
      $('#np-save').disabled = false;
      if (error) { $('#np-err').textContent = 'مش قادر أغيّر كلمة المرور دلوقتي'; return; }
      closeSheet(); toast('اتغيرت كلمة المرور');
    };
  };
}

/* ---------- install (PWA) ---------- */
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isMobileBrowser = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || (navigator.maxTouchPoints > 1 && window.innerWidth < 820);
const installDismissed = () => { try { return localStorage.getItem('sohbaInstallDismissed') === '1'; } catch (e) { return false; } };
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; paintInstall(); });
window.addEventListener('appinstalled', () => {
  installEvt = null; paintInstall(); toast('اتثبتت صحبة على جهازك');
});
function paintInstall() {
  const slot = $('#install-slot');
  if (!slot) return;
  if (isStandalone() || installDismissed() || (!installEvt && !isMobileBrowser())) { slot.innerHTML = ''; return; }
  slot.innerHTML = `<div class="card pad install-bar">
      <span class="brand-dot">S</span>
      <div class="install-txt"><b>ثبّت صحبة على جهازك</b><span class="muted small">أيقونة على الشاشة الرئيسية، وتفتح أسرع.</span></div>
      <button class="btn btn-primary btn-sm" id="install-go">ثبّت التطبيق</button>
      <button class="icon-btn" id="install-x" aria-label="إخفاء">${icon('x')}</button>
    </div>`;
  $('#install-go').onclick = doInstall;
  $('#install-x').onclick = () => { try { localStorage.setItem('sohbaInstallDismissed', '1'); } catch (e) { } slot.innerHTML = ''; };
}
async function doInstall() {
  if (installEvt) {
    const evt = installEvt; installEvt = null;
    try {
      evt.prompt();
      const r = await evt.userChoice;
      if (r && r.outcome === 'accepted') { paintInstall(); return; }
      toast('لو مظهرش، اضغط تاني وهقولك خطوات التثبيت');
      paintInstall();
    } catch (e) { showInstallSteps(); }
    return;
  }
  showInstallSteps();
}
function showInstallSteps() {
  const ua = navigator.userAgent || '';
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const steps = ios
    ? ['افتح صحبة في Safari.', 'دوس زر المشاركة في تحت الشاشة.', 'اختار "إضافة إلى الشاشة الرئيسية" وبعدين "إضافة".']
    : ['افتح صحبة في Chrome.', 'دوس على النقط التلاتة فوق في المتصفح.', 'اختار "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية".'];
  openSheet(`<h3>تثبيت صحبة</h3>
    <p class="muted small" style="margin:2px 0 10px">التثبيت بيتعمل من المتصفح نفسه، مش من جوه التطبيق.</p>
    <ol class="install-steps">${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    <p class="muted small" style="margin-top:10px">لو مش لاقي الخيار: افتح اللينك في Chrome على أندرويد أو Safari على الآيفون.</p>`);
}

/* ---------- boot ---------- */
(async function boot() {
  initTheme();
  initLang();
  try {
    const { data: { session } } = await sb.auth.getSession();
    S.session = session;
    if (session) { await loadMe(); startPollers(); }
  } catch (e) { }
  setTimeout(() => { const sp = $('#splash'); if (sp) { sp.classList.add('hide'); setTimeout(() => sp.remove(), 400); } }, 500);
  if (!location.hash) location.hash = S.session ? '#/feed' : '#/auth';
  if ('serviceWorker' in navigator) {
    try { await navigator.serviceWorker.register('sw.js', { scope: './' }); } catch (e) { }
  }
  await render();
  paintInstall();
  window.addEventListener('hashchange', () => render());
  $$('.tab').forEach(t => t.addEventListener('click', (e) => { e.preventDefault(); nav(t.dataset.nav); }));
  sb.auth.onAuthStateChange((evt) => { if (evt === 'SIGNED_OUT') { S.session = null; S.me = null; nav('#/auth'); } });
})();
