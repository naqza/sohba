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
const fmtN = (n) => { n = Math.max(0, +n || 0); if (n < 1000) return n ? String(n) : ''; if (n < 1e6) return (n / 1000).toFixed(n < 10000 ? 1 : 0).replace(/\.0$/, '') + 'K'; return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'; };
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
  const en = S.lang === 'en';
  if (diff < 60) return en ? 'now' : 'الآن';
  if (diff < 3600) { const m = Math.floor(diff / 60); return en ? m + 'm ago' : `قبل ${m} د`; }
  if (diff < 86400) { const h = Math.floor(diff / 3600); return en ? h + 'h ago' : `قبل ${h} س`; }
  if (diff < 604800) { const k = Math.floor(diff / 86400); return en ? (k === 1 ? 'yesterday' : k + ' days ago') : (k === 1 ? 'أمس' : `قبل ${k} أيام`); }
  return new Intl.DateTimeFormat(en ? 'en-GB' : 'ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }).format(d);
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
    home: 'Home', reels: 'Reels', friends: 'Friends', groups: 'Groups', notifs: 'Alerts', me: 'Profile'
  }
};
const L = (k) => ((I18N[S.lang] || I18N.ar)[k] || I18N.ar[k] || k);

/* ---------- english dictionary + live translator ---------- */
const EN = {
"تسجيل صوتي": "Record a voice message",
"إرسال": "Send",
"تشغيل": "Play",
"التسجيل مش مدعوم في المتصفح ده": "Recording is not supported in this browser",
"مفيش صوت اتسجل": "Nothing was recorded",
"جاري الإرسال...": "Sending…",
"رسالة صوتية": "Voice message",
"مكالمة صوتية": "Voice call",
"مكالمة فيديو": "Video call",
"مكالمة فائتة": "Missed call",
"مكالمة مرفوضة": "Call declined",
"مكالمة ملغية": "Call cancelled",
"مكالمة فشلت": "Call failed",
"جاري الاتصال...": "Calling…",
"مكالمة واردة": "Incoming call",
"مكالمة فيديو واردة": "Incoming video call",
"مكالمة صوتية واردة": "Incoming voice call",
"قبول": "Accept",
"رفض": "Decline",
"إنهاء": "End",
"كتم": "Mute",
"الكاميرا": "Camera",
"قلب الكاميرا": "Flip camera",
"السماعة": "Speaker",
"فيه مكالمة شغالة": "You are already on a call",
"مش قادر أفتح المايك": "Cannot open the microphone",
"الاتصال اتقطع": "The connection dropped",
"إظهار رقم الموبايل للناس": "Show phone number on profile",
"إظهار تاريخ الميلاد للناس": "Show birth date on profile",
"مقترح لك": "Suggested for you",
"المحفوظات": "Saved",
"القائمة": "Menu",
"المزيد": "More",
"مفيش محفوظات": "Nothing saved yet",
"دوس على أيقونة الحفظ في أي منشور وهتلاقيه هنا": "Tap the bookmark icon on any post and it will show up here.",
"المنشورات اللي حفظتها اتشالت": "The posts you saved were removed.",
"اتحفظ في المحفوظات": "Saved to your saved posts",
"اتشال من المحفوظات": "Removed from saved posts",
"الآن": "now",
"أمس": "yesterday",
"الإعدادات": "Settings",
"إعدادات": "Settings",
"المظهر": "Appearance",
"النظام": "System",
"فاتح": "Light",
"غامق": "Dark",
"اللغة": "Language",
"الحساب": "Account",
"الاسم والنبذة والصورة": "Name, bio and photo",
"رقم الهاتف": "Phone number",
"تغيير كلمة المرور": "Change password",
"تسجيل الخروج": "Log out",
"الإشعارات": "Notifications",
"التفاعلات": "Reactions",
"التعليقات": "Comments",
"المتابعات": "Follows",
"الرسائل": "Messages",
"منشورات المجموعات": "Group posts",
"الخصوصية": "Privacy",
"عن التطبيق": "About",
"الإصدار": "Version",
"تثبيت التطبيق": "Install app",
"الرئيسية": "Home",
"الريلز": "Reels",
"الأصدقاء": "Friends",
"المجموعات": "Groups",
"حسابي": "Profile",
"تعذر إنشاء الحساب، حاول تاني.": "Could not create the account. Try again.",
"الرقم ده مسجل قبل كده، جرّب تسجيل الدخول.": "This number is already registered. Try signing in.",
"الرقم أو كلمة السر غلط.": "Wrong number or password.",
"كلمة السر قصيرة، لازم 6 حروف على الأقل.": "Password is too short, at least 6 characters.",
"محاولات كتير، استنى شوية وجرّب تاني.": "Too many attempts. Wait a moment and try again.",
"حصل خطأ، جرّب تاني.": "Something went wrong. Try again.",
"حصل خطأ": "Something went wrong",
"تعذر تحميل البروفايل": "Could not load the profile",
"مستخدم": "User",
"الوضع الليلي": "Dark mode",
"الوضع النهاري": "Light mode",
"رجوع": "Back",
"خيارات": "Options",
"بحث": "Search",
"إعجاب": "Like",
"أعجب بمنشورك": "liked your post",
"أحب": "Love",
"أحب منشورك": "loved your post",
"اهتمام": "Care",
"اهتم بمنشورك": "cared about your post",
"ضحك": "Haha",
"ضحك على منشورك": "laughed at your post",
"مفاجأة": "Wow",
"اتفاجئ بمنشورك": "was surprised by your post",
"حزن": "Sad",
"حزن على منشورك": "was sad about your post",
"غضب": "Angry",
"غضب من منشورك": "was angry at your post",
"تعليق": "Comment",
"مشاركة": "Share",
"اتخفى المنشور من الفيد": "Post hidden from feed",
"خيارات المنشور": "Post options",
"نسخ الرابط": "Copy link",
"إخفاء المنشور": "Hide post",
"مش هتشوفه تاني في الفيد": "You won't see it in your feed again",
"حفظ المنشور": "Save post",
"هتلاقيه في المحفوظات": "You'll find it in your saved items",
"حذف المنشور": "Delete post",
"حذف المنشور؟": "Delete post?",
"المنشور والتعليقات هيتشالوا خلاص.": "The post and its comments will be removed.",
"حذف": "Delete",
"إلغاء": "Cancel",
"اتنسخ الرابط": "Link copied",
"مش قادر أنسخ": "Could not copy",
"اتحفظ": "Saved",
"اتحذف": "Deleted",
"مش قادر أحذف المنشور": "Could not delete the post",
"إنشاء ستوري": "Create story",
"ستوري": "Story",
"ستوريك": "your story",
"الملف كبير، أقصى حجم ٤٥ ميجا": "File is too big, 45 MB max",
"بنرفع الستوري...": "Uploading your story...",
"الرفع فشل": "Upload failed",
"اتنشر الستوري، هيقعد ٢٤ ساعة": "Story posted, it stays for 24 hours",
"مش قادر أنشر الستوري": "Could not post the story",
"التفاعل مش راضي يتسجل": "Could not save the reaction",
"مش قادر أسجل التفاعل، جرّب تاني": "Could not save the reaction, try again",
"قفل": "Close",
"المشاهدات": "Views",
"شوف تفاعل اللي شافوا الستوري": "See how viewers reacted",
"لسه محدش شاف الستوري": "No views yet",
"مشاركة على صفحتي": "Share to my profile",
"مشاركة على صفحتك": "Share to your profile",
"هتظهر في بروفايلك وفي الفيد": "Shows on your profile and in the feed",
"اكتب حاجة عن المنشور (اختياري)": "Write something about the post (optional)",
"منشور أصلي": "Original post",
"المنشور الأصلي": "Original post",
"اتنشر على صفحتك": "Posted to your profile",
"مشاركة المنشور": "Share post",
"مشاركة عبر…": "Share via…",
"مشاركة عبر": "Share via",
"إرسال في رسالة": "Send in a message",
"نسخ": "Copy",
"انسخ الرابط من الخانة": "Copy the link from the box",
"صحبة": "Sohba",
"شوف المنشور ده على صحبة": "Check out this post on Sohba",
"شوف المنشور ده على صحبة:\n": "Check out this post on Sohba:\n",
"متابعش حد لسه. افتح بروفايل أي حد وابعتله الرسالة من هناك.": "You don't follow anyone yet. Open someone's profile and message them from there.",
"ابعت لـ": "Send to",
"مش قادر أفتح المحادثة": "Could not open the conversation",
"الرسالة مش راضية تتبعت": "The message would not send",
"اتبعت في رسالة": "Sent in a message",
"شارك لحظاتك، كلّم أصحابك، واعمل جروبات": "Share your moments, talk to your friends, start groups",
"تسجيل الدخول": "Sign in",
"حساب جديد": "New account",
"الاسم": "Name",
"اسمك زي ما تحب يظهر": "The name you want to show",
"رقم الموبايل": "Mobile number",
"كلمة السر": "Password",
"حروف على الأقل": "characters at least",
"6 حروف على الأقل": "6 characters at least",
"إنشاء الحساب": "Create account",
"دخول": "Sign in",
"بتسجيلك أنت موافق إن ده حساب شخصي بسيط للتجربة.": "By signing up you agree this is a simple personal account for trying the app.",
"نسيت كلمة السر؟ كلّم الدعم من داخل التطبيق.": "Forgot your password? Contact support from inside the app.",
"اكتب رقم موبايل صحيح.": "Enter a valid mobile number.",
"كلمة السر 6 حروف على الأقل.": "Password must be at least 6 characters.",
"اكتب اسمك.": "Enter your name.",
"لحظة...": "One moment...",
"منشور جديد": "New post",
"دوّر على شخص أو منشور": "Search for a person or a post",
"في إيه في دماغك؟": "What's on your mind?",
"إيه اللي في دماغك؟": "What's on your mind?",
"آخر الأخبار": "Latest news",
"مفيش نتايج": "No results",
"جرّب كلمة تانية": "Try another word",
"أشخاص": "People",
"منشورات": "Posts",
"تعذر تحميل المنشورات": "Could not load posts",
"اتأكد من الاتصال وجرّب تاني": "Check your connection and try again",
"لسه مفيش منشورات": "No posts yet",
"ابدأ أنت بأول منشور": "Start with the first post",
"وصلت لآخر المنشورات": "You've reached the end of the posts",
"صورة": "Photo",
"فيديو": "Video",
"ريل": "Reel",
"نشر": "Post",
"الصورة كبيرة، الحد 6 ميجا": "Photo is too big, 6 MB max",
"الفيديو كبير، الحد 45 ميجا": "Video is too big, 45 MB max",
"اكتب حاجة أو اختار صورة/فيديو": "Write something or pick a photo/video",
"جاري الرفع...": "Uploading...",
"جاري النشر...": "Posting...",
"اتنشر": "Posted",
"الملف مش راضي يرفع، جرّب ملف أصغر": "The file would not upload, try a smaller one",
"النشر فشل، جرّب تاني": "Posting failed, try again",
"المنشور": "Post",
"المنشور مش موجود": "Post not found",
"يمكن صاحبه حذفه": "Its author may have deleted it",
"اكتب تعليق...": "Write a comment...",
"اكتب تعليق": "Write a comment",
"التعليق مش راضي ينزل": "The comment would not post",
"كن أول واحد يعلّق": "Be the first to comment",
"البروفايل": "Profile",
"المستخدم مش موجود": "User not found",
"منشور": "post",
"متابع": "followers",
"يتابع": "following",
"تعديل البروفايل": "Edit profile",
"ثبّت التطبيق": "Install app",
"خروج": "Log out",
"إلغاء المتابعة": "Unfollow",
"متابعة": "Follow",
"رسالة": "Message",
"مفيش منشورات لسه": "No posts yet",
"مش قادر أعمل ده دلوقتي": "Can't do that right now",
"تغيير الصورة": "Change photo",
"نبذة عنك": "Your bio",
"اكتب حاجة عن نفسك": "Write something about yourself",
"حفظ": "Save",
"الصورة كبيرة، الحد 8 ميجا": "Photo is too big, 8 MB max",
"جاري رفع الصورة...": "Uploading the photo...",
"تم تحديث الصورة": "Photo updated",
"أضف صورة غلاف": "Add a cover photo",
"تغيير الغلاف": "Change cover",
"جاري رفع الغلاف...": "Uploading the cover...",
"تم تحديث الغلاف": "Cover updated",
"الصورة كبيرة، الحد 12 ميجا": "Photo is too big, 12 MB max",

"الرفع فشل، جرّب صورة أصغر": "Upload failed, try a smaller photo",
"الحفظ فشل، جرّب تاني.": "Save failed, try again.",
"دوّر على حد بالاسم": "Search for someone by name",
"ناس تعرفهم": "People you may know",
"جرّب اسم تاني": "Try another name",
"لسه مفيش مستخدمين تانيين": "No other users yet",
"مجموعة جديدة": "New group",
"مفيش مجموعات لسه": "No groups yet",
"اعمل أول مجموعة وابدأ": "Create the first group and get started",
"اسم المجموعة": "Group name",
"مثلاً: أصحاب الجامعة": "For example: university friends",
"وصف": "Description",
"المجموعة دي عن إيه؟": "What is this group about?",
"إنشاء": "Create",
"اكتب اسم المجموعة.": "Enter the group name.",
"الإنشاء فشل، جرّب تاني.": "Creating failed, try again.",
"اتعملت المجموعة": "Group created",
"المجموعة": "Group",
"المجموعة مش موجودة": "Group not found",
"مجموعة على صحبة": "A group on Sohba",
"عضو": "member",
"خروج من المجموعة": "Leave group",
"انضم للمجموعة": "Join group",
"اكتب حاجة للمجموعة...": "Write something to the group...",
"ابدأ أنت": "You start",
"انضم وابدأ النقاش": "Join and start the discussion",
"خرجت من المجموعة": "You left the group",
"انضميت": "Joined",
"ريل جديد": "New reel",
"مفيش ريلز لسه": "No reels yet",
"اعمل أول ريل من زر + فوق، أو من صندوق المنشور واختار \"ريل\"": "Make the first reel with the + button above, or from the post box choose \"Reel\"",
"تعذر تحميل المحادثات": "Could not load conversations",
"مفيش محادثات": "No conversations",
"افتح بروفايل أي حد واضغط \"رسالة\"": "Open anyone's profile and tap \"Message\"",
"ابدأ الكلام": "Start the conversation",
"المحادثة": "Conversation",
"المحادثة مش موجودة": "Conversation not found",
"اكتب رسالة...": "Write a message...",
"اكتب رسالة": "Write a message",
"منشورك": "your post",
"علّق على منشورك": "commented on your post",
"بدأ يتابعك": "started following you",
"بعثلك رسالة": "sent you a message",
"نشر في مجموعة": "posted in a group",
"تفاعل معاك": "reacted to you",
"أعجب بستوريك": "liked your story",
"أحب بستوريك": "loved your story",
"أحب ستوريك": "loved your story",
"أهتم بستوريك": "cared about your story",
"اهتم بستوريك": "cared about your story",
"ضحك على ستوريك": "laughed at your story",
"حزن على ستوريك": "was sad about your story",
"غضب من ستوريك": "was angry at your story",
"تفاعل على ستوريك": "reacted to your story",

"مفيش إشعارات لسه": "No notifications yet",
"لما حد يعمل حاجة هتلاقيها هنا": "When someone does something, you'll see it here",
"حد": "Someone",
"مش قادر أحفظ الإعداد": "Could not save the setting",
"حساب خاص": "Private account",
"مش في التحديث ده": "Not in this update",
"الحساب الخاص محتاج موافقة على كل متابعة، وده لسه متبناش.": "A private account needs approval for every follow, and that isn't built yet.",
"التطبيق مثبت على جهازك": "The app is installed on your device",
"كلمة المرور الجديدة": "New password",
"٦ حروف على الأقل": "6 characters at least",
"تأكيد كلمة المرور": "Confirm password",
"كلمة المرور لازم ٦ حروف على الأقل": "Password must be at least 6 characters",
"الكلمتين مش زي بعض": "The two passwords don't match",
"مش قادر أغيّر كلمة المرور دلوقتي": "Can't change the password right now",
"اتغيرت كلمة المرور": "Password changed",
"اتثبتت صحبة على جهازك": "Sohba is installed on your device",
"ثبّت صحبة على جهازك": "Install Sohba on your device",
"أيقونة على الشاشة الرئيسية، وتفتح أسرع.": "An icon on your home screen, and it opens faster.",
"أيقونة على الشاشة الرئيسية، وتفتح أسرع": "An icon on your home screen, and it opens faster",
"إخفاء": "Hide",
"لو مظهرش، اضغط تاني وهقولك خطوات التثبيت": "If nothing appears, tap again and I'll show you the install steps",
"افتح صحبة في Safari.": "Open Sohba in Safari.",
"دوس زر المشاركة في تحت الشاشة.": "Tap the share button at the bottom of the screen.",
"اختار \"إضافة إلى الشاشة الرئيسية\" وبعدين \"إضافة\".": "Choose \"Add to Home Screen\" then \"Add\".",
"افتح صحبة في Chrome.": "Open Sohba in Chrome.",
"دوس على النقط التلاتة فوق في المتصفح.": "Tap the three dots at the top of the browser.",
"اختار \"تثبيت التطبيق\" أو \"إضافة إلى الشاشة الرئيسية\".": "Choose \"Install app\" or \"Add to Home Screen\".",
"تثبيت صحبة": "Install Sohba",
"التثبيت بيتعمل من المتصفح نفسه، مش من جوه التطبيق.": "Installing is done from the browser itself, not from inside the app.",
"التثبيت بيتعمل من المتصفح نفسه، مش من جوه التطبيق": "Installing is done from the browser itself, not from inside the app",
"لو مش لاقي الخيار: افتح اللينك في ": "If you can't find the option: open the link in ",
" على أندرويد أو ": " on Android or ",
" على الآيفون.": " on iPhone.",
"اضبط الصورة": "Adjust the photo",
"تم": "Done",
"ستوري ": "Story ",
"عربي": "عربي",
"تلقائي": "Automatic",
"English": "English",
  "أصدقاء مشتركون": "Mutual friends",
  "لوحة التحكم": "Dashboard",
  "الكل": "All",
  "ريلز": "Reels",
  "صور": "Photos",
  "ذكريات": "Memories",
  "أحداث": "Events",
  "التفاصيل الشخصية": "Personal details",
  "شوف تفاصيل أكتر": "See more details",
  "العمل": "Work",
  "التعليم": "Education",
  "شوف تعليم أكتر": "See more education",
  "بيانات الاتصال": "Contact info",
  "شوف الكل": "See all",
  "صديق مشترك": "Mutual friend",
  "صديق جديد": "New friend",
  "الهايلايتس": "Highlights",
  "جديد": "New",
  "مفيش ذكريات لسه": "No memories yet",
  "مفيش أحداث لسه": "No events yet",
  "مفيش صور لسه": "No photos yet",
  "اختار صورة للهايلايت": "Pick a photo for the highlight",
  "اسم الهايلايت": "Highlight name",
  "تم حفظ الهايلايت": "Highlight saved",
  "هايلايت": "Highlight",
  "مش قادر أحفظ": "Could not save",
  "المدينة": "City",
  "الجامعة": "University",
  "المدرسة": "School",
  "الوظيفة": "Job title",
  "الشركة": "Company",
  "تاريخ الميلاد": "Date of birth",
  "ضيف بياناتك من القلم": "Add your details with the pencil",
  "تعديل": "Edit",
  "لسه محدش شاف الستوري.": "No views yet.",
  "مفيش حاجة هنا لسه": "Nothing here yet",
  "اختار صورة من المعرض": "Pick a photo from your gallery",
  "اختار \"إضافة إلى الشاشة الرئيسية\" وبعدين \"إضافة\".": "Choose \"Add to Home Screen\" then \"Add\".",
  "اختار \"تثبيت التطبيق\" أو \"إضافة إلى الشاشة الرئيسية\".": "Choose \"Install app\" or \"Add to Home Screen\".",
  "لو مش لاقي الخيار: افتح اللينك في Chrome على أندرويد أو Safari على الآيفون.": "If you can't find the option: open the link in Chrome on Android or Safari on iPhone.",
  "اعمل أول ريل من صندوق المنشور في الرئيسية واختار \"ريل\"": "Make your first reel from the composer on the home screen and choose \"Reel\"",
  "افتح بروفايل أي حد واضغط \"رسالة\"": "Open anyone's profile and tap \"Message\"",
  "خلّي صحبة تنبّهك": "Let Sohba reach you",
  "عشان تعرف لو حد اتصل أو بعتلك رسالة وانت برّه التطبيق.": "Get a call or message alert even when the app is closed.",
  "تشغيل": "Turn on",
  "التنبيهات على الجهاز": "Device notifications",
  "مفعّلة": "On",
  "مقفولة من المتصفح": "Blocked in browser",
  "مش مدعومة هنا": "Not supported here",
  "التنبيهات شغالة": "Notifications are on",
  "مش قادر أشغّل التنبيهات": "Couldn't turn notifications on",
  "التنبيهات مقفولة من إعدادات المتصفح. افتح إعدادات الموقع وفعّل التنبيهات.": "Notifications are blocked in your browser settings. Allow them for this site.",
  "المتصفح ده مش بيدعم التنبيهات": "This browser doesn't support notifications",
  "المكالمة خلصت": "The call has ended",
};
const FRAG = [
  [/^قبل (\d+) د$/, (m) => m[1] + 'm ago'],
  [/^قبل (\d+) س$/, (m) => m[1] + 'h ago'],
  [/^قبل (\d+) أيام$/, (m) => m[1] + ' days ago'],
  [/^قبل (\d+) يوم$/, (m) => m[1] + ' days ago'],
  [/^(\d+) عضو$/, (m) => m[1] + (m[1] === '1' ? ' member' : ' members')],
  [/^(\d+) عضو · عضو$/, (m) => m[1] + ' members · joined'],
  [/^منشورات (.+)$/, (m) => 'Posts by ' + m[1]],
  [/^المشاهدات \((\d+)\)$/, (m) => 'Views (' + m[1] + ')'],
  [/^الإصدار (.+)$/, (m) => 'Version ' + m[1]],
  [/^ستوري (.+)$/, (m) => 'Story by ' + m[1]],
  [/^(\d+) تعليق$/, (m) => m[1] + (m[1] === '1' ? ' comment' : ' comments')],
  [/^(\d+) مشاهدة$/, (m) => m[1] + ' views'],
  [/^(\d+) مشاركة$/, (m) => m[1] + ' shares'],
  [/^(\d+) منشور$/, (m) => m[1] + ' posts'],
  [/^(\d+) متابع$/, (m) => m[1] + ' followers'],
  [/^(\d+) يتابع$/, (m) => m[1] + ' following'],
];
function trStr(s) {
  if (!s) return s;
  if (Object.prototype.hasOwnProperty.call(EN, s)) return EN[s];
  for (let i = 0; i < FRAG.length; i++) { const m = s.match(FRAG[i][0]); if (m) return FRAG[i][1](m, s); }
  return s;
}
const T = (s) => ((S.lang || 'ar') === 'en' ? trStr(s) : s);
const SKIP_TX = '.post-body,.reel-cap,.chat-body,.msg-body,.bio,.crop-stage';
function trNode(node) {
  if (!node) return;
  if (node.nodeType === 3) {
    const p = node.parentElement;
    if (!p || (p.closest && p.closest(SKIP_TX))) return;
    const raw = node.nodeValue, s = raw.trim();
    if (!s) return;
    const tr = trStr(s);
    if (tr !== s) node.nodeValue = raw.replace(s, tr);
    return;
  }
  if (node.nodeType !== 1) return;
  if (node.closest && node.closest(SKIP_TX)) return;
  const attrs = ['placeholder', 'aria-label', 'title', 'alt'];
  for (let i = 0; i < attrs.length; i++) {
    const v = node.getAttribute && node.getAttribute(attrs[i]);
    if (v) { const tv = v.trim(), tr = trStr(tv); if (tr !== tv) node.setAttribute(attrs[i], tr); }
  }
  const kids = node.childNodes;
  for (let i = 0; i < kids.length; i++) trNode(kids[i]);
}
let TR_OBS = null;
function startTranslator() {
  if (TR_OBS) return;
  TR_OBS = new MutationObserver((muts) => {
    if ((S.lang || 'ar') !== 'en') return;
    for (let i = 0; i < muts.length; i++) {
      const an = muts[i].addedNodes;
      for (let j = 0; j < an.length; j++) trNode(an[j]);
    }
  });
  TR_OBS.observe(document.body, { childList: true, subtree: true });
  if ((S.lang || 'ar') === 'en') trNode(document.body);
}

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
  const bar = S.theme === 'dark' ? '#0A0C13' : '#FFFFFF';
  document.querySelectorAll('meta[name=theme-color]').forEach((m) => m.setAttribute('content', bar));
}
function setAppearance(a) { S.appearance = a; try { localStorage.setItem('sohba.appearance', a); } catch (e) { } applyTheme(); render(); }
function toggleTheme() { setAppearance(S.theme === 'dark' ? 'light' : 'dark'); }
function deviceLang() {
  const list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']) || [];
  for (let i = 0; i < list.length; i++) {
    const t = String(list[i] || '').toLowerCase();
    if (t.indexOf('ar') === 0) return 'ar';
    if (t.indexOf('en') === 0) return 'en';
  }
  return 'en';
}
function resolveLang(pref) {
  if (pref === 'ar' || pref === 'en') return pref;
  return deviceLang();
}
function initLang() {
  let pref = 'ar';
  try { const v = localStorage.getItem('sohba.lang'); if (v === 'ar' || v === 'en' || v === 'auto') pref = v; } catch (e) { }
  S.langPref = pref;
  S.lang = resolveLang(pref);
  applyLang();
}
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
function setLang(l) {
  S.langPref = (l === 'ar' || l === 'en') ? l : 'ar';
  S.lang = S.langPref;
  try { localStorage.setItem('sohba.lang', S.langPref); } catch (e) { }
  applyLang(); render();
  if (S.lang === 'en') setTimeout(() => trNode(document.body), 30);
  if (S.me && S.me.id) {
    sb.from('profiles').update({ lang: S.langPref }).eq('id', S.me.id).then((r) => { if (!r.error) S.me.lang = S.langPref; });
  }
}

/* ---------- auth ---------- */
function normPhone(raw) {
  let v = String(raw || '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/[^\d+]/g, '').replace(/^\+/, '');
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
  const { data, error } = await sb.from('profiles').select('id,name,bio,avatar_url,cover_url,created_at,lang').eq('id', session.user.id).maybeSingle();
  if (error) { toast('تعذر تحميل البروفايل'); }
  S.me = data || { id: session.user.id, name: 'مستخدم', bio: '', avatar_url: null, cover_url: null };
  startRing();
  if (S.me && (S.me.lang === 'ar' || S.me.lang === 'en') && S.me.lang !== S.langPref) {
    S.langPref = S.me.lang; S.lang = S.me.lang; applyLang();
    if (S.lang === 'en') setTimeout(() => trNode(document.body), 30);
  }
  return S.me;
}
async function logout() {
  try { stopRing(); } catch (e) { }
  try { cleanupCall(); } catch (e) { }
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
  document.body.classList.toggle('t3d', ['feed','reels','groups','notifications','me','u','messages','chat','settings','edit','auth','post','g'].includes(name));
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
    case 'saved': await screenSaved(); break;
    case 'messages': await screenMessages(); break;
    case 'chat': await screenChat(arg); break;
    case 'notifications': await screenNotifications(); break;
    case 'settings': await screenSettings(); break;
    case 'compose': await screenCompose(); break;
    default: await screenFeed();
  }
}

function setAppbar(title, start = '', end = '') {
  if (title && !title.includes('brand-dot')) title = title.startsWith('!') ? title.slice(1) : `<span class="brand-dot">S</span>` + title;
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
  compose: () => nav('#/compose'),
  menu: () => openAppMenu()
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
const POST_SELECT = 'id,body,image_url,video_url,is_reel,created_at,group_id,share_of,author:profiles!posts_author_id_fkey(id,name,avatar_url,verified),likes:post_likes(count),comments:comments(count),grp:groups(id,name)';

const LIKE_RX = { k: 'like', e: '👍', label: 'إعجاب', verb: 'أعجب بمنشورك' };
/* the six options the user asked for, in his order */
const REACTIONS = [
  { k: 'laugh', e: '😂', label: 'ضحك',    verb: 'ضحك على منشورك' },
  { k: 'love',  e: '😍', label: 'أحب',    verb: 'أحب منشورك' },
  { k: 'care',  e: '❤️', label: 'اهتمام', verb: 'اهتم بمنشورك' },
  { k: 'wow',   e: '😮', label: 'مفاجأة', verb: 'اتفاجئ بمنشورك' },
  { k: 'sad',   e: '😥', label: 'حزن',    verb: 'حزن على منشورك' },
  { k: 'angry', e: '😡', label: 'غضب',    verb: 'غضب من منشورك' }
];
const ALL_RX = [LIKE_RX].concat(REACTIONS);
const RX = {};
const rxOf = (k) => ALL_RX.find(r => r.k === (k || 'like')) || LIKE_RX;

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
  const items = ALL_RX.map(r => r.k).filter(k => st.counts[k]);
  return `<button class="rx-sum" data-rx-sum="${postId}">${items.map(k => `<span class="rx-chip">${rxOf(k).e}<b>${st.counts[k]}</b></span>`).join('')}<span class="rx-total">${st.total}</span></button>`;
}

function rxButtonHTML(postId) {
  const st = RX[postId];
  if (st && st.mine) { const r = rxOf(st.mine); return `<span class="rx-emoji">${r.e}</span><span>${r.label}</span>`; }
  return `${icon('heart')}<span>إعجاب</span>`;
}

const SHARE_SELECT = 'id,body,image_url,video_url,created_at,author:profiles!posts_author_id_fkey(id,name,avatar_url,verified)';
async function hydrateShares(posts) {
  const list = posts || [];
  const ownIds = [...new Set(list.map((p) => p && p.id).filter(Boolean))];
  if (ownIds.length) {
    const { data: sh } = await sb.from('posts').select('share_of').in('share_of', ownIds);
    const counts = {};
    (sh || []).forEach((r) => { counts[r.share_of] = (counts[r.share_of] || 0) + 1; });
    list.forEach((p) => { if (p) p.share_count = counts[p.id] || 0; });
  }
  const ids = [...new Set((posts || []).map((p) => p && p.share_of).filter(Boolean))];
  if (!ids.length) return posts;
  const { data } = await sb.from('posts').select(SHARE_SELECT).in('id', ids);
  const map = {};
  (data || []).forEach((x) => { map[x.id] = x; });
  (posts || []).forEach((p) => { if (p && p.share_of) p.shared = map[p.share_of] || null; });
  return posts;
}
function quotedInnerHTML(o) {
  return `<div class="quoted-head">${avatar(o.author || { name: '؟' }, 26)}<span class="quoted-name">${esc((o.author && o.author.name) || 'منشور')}</span><span class="quoted-tag">منشور أصلي</span></div>
    ${o.body ? `<div class="quoted-body">${esc(o.body)}</div>` : ''}
    ${o.image_url ? `<div class="quoted-media"><img src="${esc(o.image_url)}" alt="" loading="lazy"></div>` : ''}
    ${o.video_url ? `<div class="quoted-media quoted-video"><span class="qv-play">${icon('video')}</span><span class="qv-label">فيديو</span></div>` : ''}`;
}
function shareCardHTML(p) {
  if (p.shared) return `<a class="quoted" href="#/p/${p.shared.id}">${quotedInnerHTML(p.shared)}</a>`;
  return `<a class="quoted quoted-gone" href="#/p/${p.share_of}">المنشور الأصلي</a>`;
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
        <div class="post-titlerow">
          <a href="#/u/${p.author.id}" class="post-name ellipsis">${esc(p.author.name)}</a>
          ${p.author.verified ? `<span class="post-v">${icon('verified')}</span>` : ''}
          ${(!mine && !FOLLOW_SET.has(p.author.id)) ? `<button class="post-follow" data-followpost="${p.author.id}">${T('متابعة')}</button>` : ''}
        </div>
        <div class="post-meta"><span>${timeAgo(p.created_at)}</span><span class="post-globe">${icon('globe')}</span>${p.grp ? `<a href="#/g/${p.grp.id}" class="post-group-tag">${icon('group')}<span>${esc(p.grp.name)}</span></a>` : ''}</div>
      </div>
      <div class="post-tools">
        <button class="icon-btn" data-menu="${p.id}" aria-label="خيارات">${icon('more')}</button>
        <button class="icon-btn" data-hide="${p.id}" aria-label="إخفاء المنشور">${icon('x')}</button>
      </div>
    </div>
    ${p.body ? `<div class="post-body">${esc(p.body)}</div>` : ''}
    ${p.image_url ? `<div class="post-media"><img src="${esc(p.image_url)}" alt="" loading="lazy"></div>` : ''}
    ${p.video_url ? `<div class="post-media"><video src="${esc(p.video_url)}" controls playsinline preload="metadata"></video></div>` : ''}
    ${p.share_of ? shareCardHTML(p) : ''}
    <div class="post-actions">
      <button class="pa-btn ${st && st.mine ? 'on' : ''}" data-react="${p.id}" aria-label="إعجاب">${icon(st && st.mine ? 'thumb-f' : 'thumb')}</button>
      <button class="pa-n" data-rx-sum="${p.id}" ${st && st.total ? '' : 'hidden'} aria-label="التفاعلات">${fmtN(st && st.total)}</button>
      <button class="pa-btn" data-open="${p.id}" aria-label="تعليق">${icon('comment-o')}${comments ? `<span class="pa-n2">${fmtN(comments)}</span>` : ''}</button>
      <button class="pa-btn" data-share="${p.id}" aria-label="مشاركة">${icon('share-o')}${p.share_count ? `<span class="pa-n2">${fmtN(p.share_count)}</span>` : ''}</button>
      <button class="pa-btn ${isSaved(p.id) ? 'on' : ''}" data-save="${p.id}" aria-label="حفظ">${icon(isSaved(p.id) ? 'bookmark-f' : 'bookmark-o')}</button>
      <span class="pa-sp"></span>
      <span class="pa-badge-slot">${reactionBadge(p.id)}</span>
    </div>
  </article>`;
}

function savedPosts() { try { return JSON.parse(localStorage.getItem('sohbaSaved') || '[]'); } catch (e) { return []; } }
function isSaved(id) { return savedPosts().includes(id); }
function toggleSave(id) {
  const list = savedPosts();
  const on = list.includes(id);
  const next = on ? list.filter((x) => x !== id) : list.concat(id);
  try { localStorage.setItem('sohbaSaved', JSON.stringify(next)); } catch (e) { }
  const nowSaved = next.includes(id);
  $$(`[data-post="${id}"] [data-save]`).forEach((b) => { b.innerHTML = icon(nowSaved ? 'bookmark-f' : 'bookmark-o'); b.classList.toggle('on', nowSaved); });
  toast(nowSaved ? 'اتحفظ في المحفوظات' : 'اتشال من المحفوظات');
}
function reactionBadge(postId) {
  const st = RX[postId];
  if (!st || !st.total) return '';
  const top = Object.keys(st.counts).sort((a, b) => st.counts[b] - st.counts[a])[0];
  if (!top || top === 'like') return `<span class="pa-badge">${icon('thumb-f')}</span>`;
  return `<span class="pa-badge pa-badge-e">${rxOf(top).e}</span>`;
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
  $('#sheet [data-pm=save]').onclick = () => { closeSheet(); toggleSave(id); };
  const del = $('#sheet [data-pm=del]'); if (del) del.onclick = () => { closeSheet(); deletePost(id); };
}

function openAppMenu() {
  openSheet(`<h3>القائمة</h3>
    <div class="list">
      <button class="list-row" data-am="feed">${icon('home')}<div class="grow" style="text-align:start"><div class="t">الرئيسية</div></div></button>
      <button class="list-row" data-am="people">${icon('users')}<div class="grow" style="text-align:start"><div class="t">الأصدقاء</div></div></button>
      <button class="list-row" data-am="groups">${icon('group')}<div class="grow" style="text-align:start"><div class="t">المجموعات</div></div></button>
      <button class="list-row" data-am="saved">${icon('bookmark-o')}<div class="grow" style="text-align:start"><div class="t">المحفوظات</div></div></button>
      <button class="list-row" data-am="settings">${icon('more')}<div class="grow" style="text-align:start"><div class="t">الإعدادات</div></div></button>
      <button class="list-row" id="am-lang">${icon('globe')}<div class="grow" style="text-align:start"><div class="t">${T('اللغة')}</div><div class="small muted">${(S.lang || 'ar') === 'en' ? 'English' : 'عربي'}</div></div><span class="set-sub">${(S.lang || 'ar') === 'en' ? 'عربي' : 'English'}</span></button>
    </div>`);
  const al = $('#am-lang'); if (al) al.onclick = () => { closeSheet(); setLang((S.lang || 'ar') === 'en' ? 'ar' : 'en'); };
  const go = { feed: '#/feed', people: '#/people', groups: '#/groups', saved: '#/saved', settings: '#/settings' };
  $$('#sheet [data-am]').forEach((b) => { b.onclick = () => { closeSheet(); nav(go[b.dataset.am]); }; });
}

/* ---------- screens: saved ---------- */
async function screenSaved() {
  setAppbar('المحفوظات', backBtn('#/feed'), themeBtn());
  const v = $('#view');
  v.innerHTML = '<div class="skel" style="height:180px"></div>';
  const ids = savedPosts();
  if (!ids.length) { v.innerHTML = emptyState('comment', 'مفيش محفوظات', 'دوس على أيقونة الحفظ في أي منشور وهتلاقيه هنا'); return; }
  const { data } = await sb.from('posts').select(POST_SELECT).in('id', ids).order('created_at', { ascending: false });
  await loadReactions((data || []).map((x) => x.id));
  await hydrateShares(data || []);
  if (!data || !data.length) { v.innerHTML = emptyState('comment', 'مفيش محفوظات', 'المنشورات اللي حفظتها اتشالت'); return; }
  v.innerHTML = `<div class="list">${data.map(postHTML).join('')}</div>`;
  bindPostList(v);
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
    <button class="story-card create" id="story-create" aria-label="${T('إنشاء ستوري')}">
      <span class="sc-av">${avatar(S.me, 46)}</span>
      <span class="sc-plus">${icon('plus')}</span>
      <span class="sc-name">${T('إنشاء ستوري')}</span>
    </button>
    ${others.map((g) => {
      const first = g.items[0];
      const bg = first.media_type === 'video' ? '' : `style="background-image:url('${esc(first.media_url)}');background-size:cover;background-position:center"`;
      return `<button class="story-card" data-story="${g.author.id}" ${bg} aria-label="ستوري ${esc(g.author.name)}">
        ${first.media_type === 'video' ? `<video class="story-bg" src="${esc(first.media_url)}" muted playsinline preload="metadata"></video>` : ''}
        <span class="sc-ring ${g.seenAll ? 'seen' : ''}">${avatar(g.author, 34)}</span>
        <span class="sc-name">${esc(g.author.name)}</span>
      </button>`;
    }).join('')}
    ${mine ? `<button class="story-card" data-story="${S.me.id}" style="background-image:url('${esc(mine.items[0].media_url)}');background-size:cover;background-position:center" aria-label="ستوريك">
        <span class="sc-ring seen">${avatar(S.me, 34)}</span>
        <span class="sc-name">${T('ستوريك')}</span>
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
  const sum = ALL_RX.filter((r) => counts[r.k]).map((r) => `<span class="rx-sum"><span>${r.e}</span>${counts[r.k]}</span>`).join('');
  openSheet(`<h3>المشاهدات (${list.length})</h3>
    ${sum ? `<div class="rx-sums">${sum}</div>` : ''}
    ${list.length ? `<div class="list">${list.map((v) => `<div class="list-row">${avatar({ id: v.viewer_id, name: v.name, avatar_url: v.avatar_url }, 40)}<div class="grow"><div class="t">${esc(v.name)}</div><div class="s">${timeAgo(v.viewed_at)}</div></div>${v.reaction ? `<span class="n-rx">${rxOf(v.reaction).e}</span>` : ''}</div>`).join('')}</div>`
      : `<p class="muted small">لسه محدش شاف الستوري.</p>`}`);
}

function bindPostList(root) {
  root.addEventListener('click', (e) => {
    const sum = e.target.closest('[data-rx-sum]');
    if (sum) { e.preventDefault(); e.stopPropagation(); return openReactors(sum.dataset.rxSum); }
    const save = e.target.closest('[data-save]');
    if (save) { e.preventDefault(); e.stopPropagation(); return toggleSave(save.dataset.save); }
    const hide = e.target.closest('[data-hide]');
    if (hide) { e.preventDefault(); e.stopPropagation(); return hidePost(hide.dataset.hide); }
    const menu = e.target.closest('[data-menu]');
    if (menu) { e.preventDefault(); e.stopPropagation(); return openPostMenu(menu.dataset.menu); }
    const fp = e.target.closest('[data-followpost]');
    if (fp) {
      e.preventDefault(); e.stopPropagation();
      const uid = fp.dataset.followpost;
      fp.disabled = true;
      sb.from('follows').insert({ follower_id: S.me.id, following_id: uid }).then((r) => {
        if (r.error) { fp.disabled = false; return toast(T('مش قادر أعمل ده دلوقتي')); }
        FOLLOW_SET.add(uid); fp.remove();
      });
      return;
    }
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
  const st = RX[postId];
  const on = !!(st && st.mine);
  $$(`[data-rx-sum="${postId}"]`).forEach((el) => {
    el.hidden = !(st && st.total);
    el.textContent = fmtN(st && st.total);
  });
  $$(`[data-react="${postId}"]`).forEach((b) => {
    b.classList.toggle('on', on);
    const ic = b.querySelector('svg.i');
    if (ic) ic.outerHTML = icon(on ? 'thumb-f' : 'thumb');
    const n = b.querySelector('.reel-n');
    if (n) n.textContent = fmtN(st && st.total);
  });
  $$(`[data-post="${postId}"] .pa-badge-slot`).forEach((el) => { el.innerHTML = reactionBadge(postId); });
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
  const order = ALL_RX.map(r => r.k).filter(k => groups[k]);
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
    <button class="share-main" data-share-act="profile"><span class="share-main-ico">${icon('user')}</span><span class="share-main-txt"><b>مشاركة على صفحتي</b><span class="s">هتظهر في بروفايلك وفي الفيد</span></span>${icon('share')}</button>
    <div class="share-grid">
      <button class="share-opt" data-share-act="copy"><span class="share-ico">🔗</span><b>نسخ الرابط</b></button>
      <button class="share-opt" data-share-act="native"><span class="share-ico">${icon('share')}</span><b>مشاركة عبر…</b></button>
      <button class="share-opt" data-share-act="msg"><span class="share-ico">💬</span><b>إرسال في رسالة</b></button>
    </div>
    <div class="link-box"><input id="share-url" readonly value="${esc(url)}"><button class="btn btn-sm" id="share-copy2">نسخ</button></div>
    <div id="share-send" hidden style="margin-top:14px"></div>`);
  const doCopy = async () => { const ok = await copyText(url); toast(ok ? 'اتنسخ الرابط' : 'انسخ الرابط من الخانة'); };
  $('#sheet [data-share-act=profile]').onclick = () => openShareComposer(postId);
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

async function openShareComposer(postId) {
  const { data: p } = await sb.from('posts').select(POST_SELECT).eq('id', postId).maybeSingle();
  if (!p) return toast('المنشور مش موجود');
  const target = p.share_of || p.id;
  const orig = p.shared || p;
  openSheet(`<h3>مشاركة على صفحتك</h3>
    <textarea id="sh-text" class="sh-text" rows="3" maxlength="600" placeholder="اكتب حاجة عن المنشور (اختياري)"></textarea>
    <div class="quoted quoted-mini">${quotedInnerHTML(orig)}</div>
    <div class="row" style="gap:8px;margin-top:12px">
      <button class="btn grow" data-x="cancel">إلغاء</button>
      <button class="btn btn-primary grow" data-x="go">نشر</button>
    </div>`);
  const ta = $('#sh-text');
  setTimeout(() => { try { ta.focus(); } catch (e) { } }, 60);
  $('#sheet [data-x=cancel]').onclick = closeSheet;
  $('#sheet [data-x=go]').onclick = async () => {
    const btn = $('#sheet [data-x=go]');
    btn.disabled = true; btn.textContent = 'جاري النشر...';
    const body = (ta.value || '').trim();
    const { error } = await sb.from('posts').insert({ author_id: S.me.id, body, share_of: target, group_id: null });
    if (error) { btn.disabled = false; btn.textContent = 'نشر'; return toast('النشر فشل، جرّب تاني'); }
    closeSheet(); toast('اتنشر على صفحتك');
    if (location.hash === '#/feed' || location.hash === '' || location.hash === '#/') { await screenFeed(); window.scrollTo(0, 0); }
    else nav('#/feed');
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
      <h1 class="auth-title notranslate">${T('صحبة')}</h1>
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
  setAppbar('!',
    `<button class="icon-btn" data-act="menu" aria-label="القائمة">${icon('menu')}</button>
     <span class="brand-word notranslate">${T('صحبة')}</span>`,
    `<button class="sq-btn" data-act="compose" aria-label="منشور جديد">${icon('plus')}</button>
     <button class="icon-btn" id="hdr-search" aria-label="بحث">${icon('search')}</button>
     ${msgBtn()}`);
  const v = $('#view');
  v.innerHTML = `<div class="search-bar" id="search-bar" hidden><div class="search-wrap">${icon('search')}<input id="feed-search" placeholder="${T('دوّر على شخص أو منشور')}" autocomplete="off" enterkeyhint="search"><button class="btn btn-ghost btn-sm" id="search-cancel">${T('إلغاء')}</button></div></div>
    <div id="search-results" hidden></div>
    <div id="feed-main">
      ${storiesHTML()}
      ${homeComposerHTML()}
      <div id="install-slot"></div>
      <div id="feed-list">${'<div class="skel"></div>'.repeat(3)}</div>
      <div id="feed-more" class="center" style="padding:14px"></div>
    </div>`;
  bindHomeComposer(v);
  const list = $('#feed-list');
  bindPostList(list);
  bindPostList($('#search-results'));
  let st;
  $('#feed-search').addEventListener('input', (e) => { clearTimeout(st); st = setTimeout(() => runSearch(e.target.value.trim()), 320); });
  S.feed = []; S.feedDone = false; S.feedCursor = null;
  await loadFeed();
  bindStories();
  loadStories();
  const hs = $('#hdr-search'); if (hs) hs.onclick = () => {
    const bar = $('#search-bar'); if (!bar) return;
    bar.hidden = false; window.scrollTo({ top: 0, behavior: 'smooth' });
    const i = $('#feed-search'); if (i) setTimeout(() => i.focus(), 60);
  };
  const sc = $('#search-cancel'); if (sc) sc.onclick = () => {
    const bar = $('#search-bar'), box = $('#search-results'), main = $('#feed-main'), i = $('#feed-search');
    if (i) i.value = '';
    if (bar) bar.hidden = true;
    if (box) { box.hidden = true; box.innerHTML = ''; }
    if (main) main.hidden = false;
  };
  loadFollowSet();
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
  await hydrateShares(plist);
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
  await hydrateShares(data);
  await loadReactions(data.map(p => p.id));
  if (!S.feed.length) list.innerHTML = '';
  list.insertAdjacentHTML('beforeend', data.map(p => postHTML(p)).join(''));
  S.feed.push(...data);
  S.feedCursor = data[data.length - 1].created_at;
  if (data.length < 12) { S.feedDone = true; $('#feed-more').innerHTML = '<span class="small muted">وصلت لآخر المنشورات</span>'; }
}

/* ---------- home composer (compact row) ---------- */
function homeComposerHTML() {
  return `<div class="hcomp" id="home-composer">
    ${avatar(S.me, 36)}
    <button class="hcomp-field" id="hcomp-field">${T('في إيه في دماغك؟')}</button>
    <button class="hcomp-btn" id="hcomp-img" aria-label="${T('صورة')}">${icon('image')}</button>
  </div>`;
}
function bindHomeComposer(root) {
  const f = root.querySelector('#hcomp-field');
  const g = root.querySelector('#hcomp-img');
  if (f) f.onclick = () => nav('#/compose');
  if (g) g.onclick = () => nav('#/compose');
}
let FOLLOW_SET = new Set();
async function loadFollowSet() {
  if (!S.me) return;
  const { data } = await sb.from('follows').select('following_id').eq('follower_id', S.me.id);
  FOLLOW_SET = new Set((data || []).map((x) => x.following_id));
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
  await hydrateShares([p]);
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
function pfRange(start) {
  if (!start) return '';
  const d = new Date(String(start) + 'T00:00:00');
  if (isNaN(d)) return '';
  const now = new Date();
  let m = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
  if (now.getDate() < d.getDate()) m -= 1;
  m = Math.max(0, m);
  const en = S.lang === 'en';
  const y = Math.floor(m / 12), mo = m % 12;
  const dur = en ? (y ? `${y} yr${y > 1 ? 's' : ''}${mo ? ` ${mo} mo` : ''}` : `${mo} mo`) : (y ? `${y} سنة${mo ? ` و${mo} شهر` : ''}` : `${mo} شهر`);
  const from = d.toLocaleDateString(en ? 'en-GB' : 'ar-EG', { month: 'short', year: 'numeric' });
  return `${from} · ${dur}`;
}

function pfDetail(iconName, text) {
  return text ? `<span class="pf-d">${icon(iconName)}<span>${esc(text)}</span></span>` : '';
}

function pfSectionHead(title, act) {
  return `<div class="pf-sh"><h3>${title}</h3><button class="pf-pen" ${act}>${icon('edit')}</button></div>`;
}

const EN_MAP = {
  'القاهرة، مصر': 'Cairo, Egypt', 'القاهرة': 'Cairo', 'الجيزة': 'Giza', 'الإسكندرية': 'Alexandria',
  'العبيور': 'Obour', 'المنيا': 'Minya', 'طنطا': 'Tanta', 'المنصورة': 'Mansoura', 'أسيوط': 'Assiut',
  'بورسعيد': 'Port Said', 'السويس': 'Suez', 'حلوان': 'Helwan', 'مدينة نصر': 'Nasr City', 'المعادي': 'Maadi',
  'جامعة عين شمس': 'Ain Shams University', 'جامعة القاهرة': 'Cairo University', 'جامعة الإسكندرية': 'Alexandria University',
  'جامعة المنصورة': 'Mansoura University', 'جامعة أسيوط': 'Assiut University', 'جامعة حلوان': 'Helwan University',
  'الجامعة الأمريكية': 'The American University in Cairo', 'جامعة النيل': 'Nile University',
  'الأزهر': 'Al-Azhar University', 'جامعة الأزهر': 'Al-Azhar University',
  'مدرسة الجيزة الثانوية': 'Giza Secondary School', 'مدرسة القاهرة الثانوية': 'Cairo Secondary School',
  'مهندس': 'Engineer', 'مبرمج': 'Developer', 'مصمم': 'Designer', 'مصمم جرافيك': 'Graphic Designer',
  'محاسب': 'Accountant', 'طبيب': 'Doctor', 'مدرس': 'Teacher', 'صيدلي': 'Pharmacist', 'محامي': 'Lawyer',
  'صحفي': 'Journalist', 'مدير': 'Manager', 'مبيعات': 'Sales', 'طالب': 'Student', 'فنان': 'Artist',
  'أعزب': 'Single', 'متجوز': 'Married', 'مخطوب': 'Engaged', 'منفصل': 'Separated'
};
const enOf = (ar, en) => {
  const e = (en || '').trim();
  if (e) return e;
  const k = (ar || '').trim();
  return EN_MAP[k] || k;
};
const valOf = (ar, en) => ((S.lang || 'ar') === 'en' ? enOf(ar, en) : (ar || ''));

function fmtDate(d) {
  if (!d) return '';
  const dt = new Date(String(d).length <= 10 ? d + 'T00:00:00' : d);
  if (isNaN(dt.getTime())) return '';
  try {
    return dt.toLocaleDateString((S.lang || 'ar') === 'en' ? 'en-GB' : 'ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch (e) { return String(d).slice(0, 10); }
}

function openDetailsEditor(p) {
  const f = (id, label, val, type) => `<div class="field"><label>${T(label)}</label><input class="input" id="${id}" type="${type || 'text'}" value="${esc(val || '')}"></div>`;
  const tg = (id, label, on) => `<label class="pf-tog"><input type="checkbox" id="${id}"${on ? ' checked' : ''}><span>${T(label)}</span></label>`;
  const bi = (id, label, ar, en) => `<div class="field bi-field">
      <label>${T(label)}</label>
      <div class="bi-row">
        <span class="bi-cell"><span class="bi-tag">AR</span><input class="input" id="${id}" placeholder="${T('عربي')}" value="${esc(ar || '')}" dir="rtl"></span>
        <span class="bi-cell"><span class="bi-tag">EN</span><input class="input" id="${id}-en" placeholder="English" value="${esc(en || '')}" dir="ltr"></span>
      </div>
    </div>`;
  openSheet(`<h3>${T('التفاصيل الشخصية')}</h3>
    ${bi('d-city', 'المدينة', p.city, p.city_en)}
    ${bi('d-edu', 'الجامعة', p.education, p.education_en)}
    ${bi('d-school', 'المدرسة', p.school, p.school_en)}
    ${bi('d-role', 'الوظيفة', p.work_role, p.work_role_en)}
    ${bi('d-company', 'الشركة', p.work_company, p.work_company_en)}
    ${f('d-phone', 'رقم الموبايل', p.phone, 'tel')}
    ${tg('d-show-phone', 'إظهار رقم الموبايل للناس', !!p.show_phone)}
    ${f('d-birth', 'تاريخ الميلاد', (p.birth_date || '').slice(0, 10), 'date')}
    ${tg('d-show-birth', 'إظهار تاريخ الميلاد للناس', !!p.show_birth_date)}
    <div class="err" id="d-err"></div>
    <button class="btn btn-primary btn-block" id="d-save" style="margin-top:8px">${T('حفظ')}</button>`);
  const sv = $('#d-save');
  sv.onclick = async () => {
    const val = (id) => { const el = $('#' + id); return el ? el.value.trim() : ''; };
    const patch = {
      city: val('d-city') || null,
      city_en: val('d-city-en') || null,
      education: val('d-edu') || null,
      education_en: val('d-edu-en') || null,
      school: val('d-school') || null,
      school_en: val('d-school-en') || null,
      work_role: val('d-role') || null,
      work_role_en: val('d-role-en') || null,
      work_company: val('d-company') || null,
      work_company_en: val('d-company-en') || null
    };
    const priv = {
      id: p.id,
      birth_date: val('d-birth') || null,
      show_phone: !!($('#d-show-phone') || {}).checked,
      show_birth_date: !!($('#d-show-birth') || {}).checked
    };
    const phv = val('d-phone');
    if (phv) priv.phone = phv;
    sv.disabled = true;
    const r = await sb.from('profiles').update(patch).eq('id', p.id);
    const r2 = r.error ? r : await sb.from('profiles_private').upsert(priv, { onConflict: 'id' });
    if (r.error || r2.error) { sv.disabled = false; const e = $('#d-err'); if (e) e.textContent = T('مش قادر أحفظ'); return; }
    closeSheet(); toast(T('اتحفظ'));
    screenProfile(p.id);
  };
}

async function uploadProfileImage(file, kind, uid) {
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) return toast(T('الصورة كبيرة، الحد 6 ميجا'));
  toast(T('جاري الرفع...'));
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${uid}/${kind}-${Date.now()}.${ext}`;
  const { error } = await sb.storage.from('social').upload(path, file, { contentType: file.type || undefined, upsert: true });
  if (error) return toast(T('الرفع فشل'));
  const { data } = sb.storage.from('social').getPublicUrl(path);
  const patch = kind === 'cover' ? { cover_url: data.publicUrl } : { avatar_url: data.publicUrl };
  const up = await sb.from('profiles').update(patch).eq('id', uid);
  if (up.error) return toast(T('مش قادر أحفظ'));
  toast(T('تم'));
  screenProfile(uid);
}

function openHighlightPicker(p, plist) {
  const imgs = (plist || []).filter((x) => x.image_url);
  if (!imgs.length) return openSheet(`<h3>${T('الهايلايتس')}</h3><p class="muted" style="padding:8px 0">${T('مفيش صور لسه')}</p>`);
  openSheet(`<h3>${T('اختار صورة للهايلايت')}</h3>
    <div class="hl-grid">${imgs.map((x, i) => `<button class="hl-pick" data-pick="${i}"><img src="${esc(x.image_url)}" alt=""></button>`).join('')}</div>
    <div id="hl-step2"></div>`);
  $$('.hl-pick').forEach((b) => {
    b.onclick = () => {
      const x = imgs[+b.dataset.pick];
      $$('.hl-pick').forEach((z) => z.classList.toggle('on', z === b));
      const box = $('#hl-step2');
      box.innerHTML = `<div class="hl-form"><img src="${esc(x.image_url)}" alt="">
        <input id="hl-title" placeholder="${T('اسم الهايلايت')}" maxlength="24">
        <button class="btn btn-primary" id="hl-save">${T('حفظ')}</button></div>`;
      const sv = $('#hl-save');
      sv.onclick = async () => {
        sv.disabled = true;
        const title = (($('#hl-title').value || '').trim()) || T('هايلايت');
        const list = (p.highlights || []).slice();
        list.push({ t: title, u: x.image_url });
        const r = await sb.from('profiles').update({ highlights: list }).eq('id', S.me.id);
        if (r.error) { sv.disabled = false; return toast(T('مش قادر أحفظ')); }
        closeSheet(); toast(T('تم حفظ الهايلايت'));
        screenProfile(S.me.id);
      };
    };
  });
}

function openHighlightView(h) {
  if (!h) return;
  const el = document.createElement('div');
  el.className = 'hl-view';
  el.innerHTML = `<div class="hl-view-in"><img src="${esc(h.u)}" alt=""><div class="hl-view-t">${esc(h.t || '')}</div></div>`;
  el.onclick = () => el.remove();
  document.body.appendChild(el);
}

async function screenProfile(id) {
  const v = $('#view');
  v.innerHTML = '<div class="skel" style="height:260px"></div>';
  const PF = 'id,name,bio,avatar_url,cover_url,created_at,verified,city,hometown,relationship,work_company,work_role,work_start,education,highlights,school,city_en,education_en,school_en,work_role_en,work_company_en';
  const { data: p } = await sb.from('profiles').select(PF).eq('id', id).maybeSingle();
  if (!p) { setAppbar('البروفايل', backBtn('#/feed')); v.innerHTML = emptyState('user', 'المستخدم مش موجود'); return; }
  const mine = p.id === S.me.id;
  $('#appbar').hidden = true;
  const [{ data: st }, { data: posts }, { data: fol }, { data: ct }] = await Promise.all([
    sb.rpc('profile_stats', { uid: p.id }),
    sb.from('posts').select(POST_SELECT).eq('author_id', p.id).order('created_at', { ascending: false }).limit(30),
    sb.from('follows').select('following_id').eq('follower_id', p.id).limit(40),
    sb.from('profile_contacts').select('phone,birth_date').eq('id', p.id).maybeSingle()
  ]);
  p.phone = (ct && ct.phone) || null;
  p.birth_date = (ct && ct.birth_date) || null;
  if (mine) {
    const { data: pv } = await sb.from('profiles_private').select('show_phone,show_birth_date').eq('id', p.id).maybeSingle();
    if (pv) { p.show_phone = pv.show_phone; p.show_birth_date = pv.show_birth_date; }
  }
  const stats = (st && st[0]) || { followers: 0, following: 0, posts: 0, is_following: false };
  const followingIds = (fol || []).map((x) => x.following_id);
  let friends = [];
  if (followingIds.length) {
    const { data: fp } = await sb.from('profiles').select('id,name,avatar_url').in('id', followingIds).limit(8);
    friends = fp || [];
  }
  await hydrateShares(posts || []);
  await loadReactions((posts || []).map((x) => x.id));
  const plist = posts || [];
  const reels = plist.filter((x) => x.is_reel);
  const photos = plist.filter((x) => x.image_url);
  const mutual = friends.slice(0, 3);
  const range = pfRange(p.work_start);
  const details = [
    pfDetail('spark', valOf(p.work_role, p.work_role_en)),
    pfDetail('pin', valOf(p.city, p.city_en)),
    pfDetail('briefcase', valOf(p.work_company, p.work_company_en)),
    pfDetail('school', valOf(p.education, p.education_en))
  ].filter(Boolean).join('');

  v.innerHTML = `<div class="pf">
    <div class="pf-cover">
      ${p.cover_url ? `<img src="${esc(p.cover_url)}" alt="">` : '<div class="pf-cover-ph"></div>'}
      <div class="pf-cover-top">
        ${mine ? '' : `<button class="pf-cbtn" id="pf-back" aria-label="رجوع">${icon('back')}</button>`}
        <span class="grow"></span>
        <button class="pf-cbtn" id="pf-pencil" aria-label="تعديل">${icon('edit')}</button>
        <button class="pf-cbtn" id="pf-search" aria-label="بحث">${icon('search')}</button>
        <button class="pf-cbtn" id="pf-more" aria-label="المزيد">${icon('more')}</button>
      </div>
      <button class="pf-cover-cam" id="pf-cover-cam" aria-label="تغيير الغلاف">${icon('camera')}</button>
      <div class="pf-av">
        ${avatar(p, 108)}
        <button class="pf-av-cam" id="pf-av-cam" aria-label="تغيير الصورة">${icon('camera')}</button>
      </div>
    </div>
    ${mine ? `<input type="file" accept="image/*" id="pf-cover-file" class="hidden"><input type="file" accept="image/*" id="pf-av-file" class="hidden">` : ''}
    <div class="pf-sheet">
      <div class="pf-namerow">
        <h2 class="pf-name">${esc(p.name)}${p.verified ? icon('verified') : ''}</h2>
        <button class="pf-chev" id="pf-chev" aria-label="المزيد">${icon('chev')}<span class="pf-dot"></span></button>
      </div>
      <div class="pf-counts"><b>${fmtN(stats.followers) || '0'}</b> <span>${T('متابع')}</span><i>·</i><b>${fmtN(stats.following) || '0'}</b> <span>${T('يتابع')}</span></div>
      ${p.bio ? `<div class="pf-bio">${esc(p.bio)}</div>` : ''}
      ${details ? `<div class="pf-details">${details}</div>` : ''}
      ${mutual.length ? `<div class="pf-mutual"><span class="pf-avs">${mutual.map((u) => avatar(u, 26)).join('')}<span class="pf-avmore">+${Math.max(1, friends.length - mutual.length)}</span></span><span class="pf-mutxt">${T('أصدقاء مشتركون')}</span></div>` : ''}
      <div class="pf-btns">
        ${mine
      ? `<button class="pf-btn pf-primary" id="pf-primary">${icon('grid')}<span>${T('لوحة التحكم')}</span></button>
           <button class="pf-btn pf-ghost" id="pf-secondary">${icon('plus')}<span>${T('إنشاء')}</span></button>`
      : `<button class="pf-btn ${stats.is_following ? 'pf-ghost' : 'pf-primary'}" id="follow-btn">${T(stats.is_following ? 'متابع' : 'متابعة')}</button>
           <button class="pf-btn pf-ghost" id="msg-btn">${icon('chat')}<span>${T('رسالة')}</span></button>`}
      </div>
      <div class="pf-tabs" id="pf-tabs">
        ${[['all', 'الكل'], ['reels', 'ريلز'], ['photos', 'صور'], ['memories', 'ذكريات'], ['events', 'أحداث']].map(([k, l], i) => `<button class="pf-tab ${i === 0 ? 'on' : ''}" data-pf-tab="${k}">${T(l)}</button>`).join('')}
      </div>
    </div>

    <div class="pf-sec">
      ${pfSectionHead(T('التفاصيل الشخصية'), 'id="pf-edit-details"')}
      <div class="pf-rows">
        ${p.city ? `<div class="pf-row">${icon('pin')}<span>${esc(valOf(p.city, p.city_en))}</span></div>` : ''}
        ${p.hometown ? `<div class="pf-row">${icon('house')}<span>${esc(valOf(p.hometown, p.hometown_en))}</span></div>` : ''}
        ${p.relationship ? `<div class="pf-row">${icon('heartline')}<span>${esc(valOf(p.relationship))}</span></div>` : ''}
        ${p.education ? `<div class="pf-row">${icon('school')}<span>${esc(valOf(p.education, p.education_en))}</span></div>` : ''}
        ${p.school ? `<div class="pf-row">${icon('school')}<span>${esc(valOf(p.school, p.school_en))}</span></div>` : ''}
        ${(p.work_role || p.work_company) ? `<div class="pf-row">${icon('briefcase')}<span>${esc([valOf(p.work_role, p.work_role_en), valOf(p.work_company, p.work_company_en)].filter(Boolean).join(' · '))}</span></div>` : ''}
        ${p.phone ? `<div class="pf-row">${icon('phone')}<span class="pf-ltr">${esc(p.phone)}</span></div>` : ''}
        ${p.birth_date ? `<div class="pf-row">${icon('calendar')}<span>${esc(fmtDate(p.birth_date))}</span></div>` : ''}
        ${mine && !(p.city || p.hometown || p.relationship || p.education || p.school || p.work_role || p.work_company || p.phone || p.birth_date) ? `<div class="pf-row pf-row-empty"><span>${T('ضيف بياناتك من القلم')}</span></div>` : ''}
      </div>
      <button class="pf-link" id="pf-more-details">${T('شوف تفاصيل أكتر')}</button>
    </div>

    ${p.work_company ? `<div class="pf-sec">
      ${pfSectionHead(T('العمل'), 'id="pf-edit-work"')}
      <div class="pf-tile">
        <span class="pf-logo">${esc((valOf(p.work_company, p.work_company_en) || 'L').trim().charAt(0))}</span>
        <div class="pf-tile-body">
          <div class="pf-tile-t">${esc(valOf(p.work_company, p.work_company_en))}</div>
          ${p.work_role ? `<div class="pf-tile-s">${esc(valOf(p.work_role, p.work_role_en))}</div>` : ''}
          ${range ? `<div class="pf-tile-m">${range}</div>` : ''}
        </div>
      </div>
    </div>` : ''}

    ${p.education ? `<div class="pf-sec">
      ${pfSectionHead(T('التعليم'), 'id="pf-edit-edu"')}
      <div class="pf-tile">
        <span class="pf-logo pf-logo-2">${icon('school')}</span>
        <div class="pf-tile-body"><div class="pf-tile-t">${esc(valOf(p.education, p.education_en))}</div></div>
      </div>
      <button class="pf-link" id="pf-more-edu">${T('شوف تعليم أكتر')}</button>
    </div>` : ''}

    ${p.phone ? `<div class="pf-sec">
      ${pfSectionHead(T('بيانات الاتصال'), 'id="pf-edit-contact"')}
      <div class="pf-row pf-row-big">${icon('phone')}<span class="pf-ltr">${esc(p.phone)}</span><span class="pf-more3">+3</span>${icon('lock')}</div>
    </div>` : ''}

    ${friends.length ? `<div class="pf-sec">
      <div class="pf-sh"><h3>${T('الأصدقاء')}</h3><a class="pf-seeall" href="#/people">${T('شوف الكل')}</a></div>
      <div class="pf-friends">${friends.slice(0, 4).map((u) => `<a class="pf-fr" href="#/u/${u.id}">${avatar(u, 66)}<span class="pf-fr-n">${esc(u.name)}</span><span class="pf-fr-s">${T(mutual.length ? 'صديق مشترك' : 'صديق جديد')}</span></a>`).join('')}</div>
    </div>` : ''}

    <div class="pf-sec">
      <div class="pf-sh"><h3>${T('الهايلايتس')}</h3></div>
      <div class="pf-hl">
        ${mine ? `<button class="pf-hl-new" id="pf-hl-new">${icon('plus')}<span>${T('جديد')}</span></button>` : ''}
        ${(p.highlights || []).map((h, i) => `<button class="pf-hl-item" data-hl="${i}"><img src="${esc(h.u)}" alt=""><span class="pf-hl-t">${esc(h.t || '')}</span></button>`).join('')}
      </div>
    </div>

    <div id="pf-list">${plist.length ? plist.map((x) => postHTML(x)).join('') : emptyState('edit', 'مفيش منشورات لسه')}</div>
  </div>`;
  bindPostList(v);

  const EMPTY_BY_TAB = { memories: 'مفيش ذكريات لسه', events: 'مفيش أحداث لسه', reels: 'مفيش ريلز لسه', photos: 'مفيش صور لسه' };
  const paint = (list, key) => {
    const box = $('#pf-list');
    if (!box) return;
    const msg = EMPTY_BY_TAB[key] || 'مفيش حاجة هنا لسه';
    box.innerHTML = list.length ? list.map((x) => postHTML(x)).join('') : emptyState('edit', T(msg));
  };
  $$('[data-pf-tab]', v).forEach((b) => {
    b.onclick = () => {
      $$('[data-pf-tab]', v).forEach((x) => x.classList.toggle('on', x === b));
      const k = b.dataset.pfTab;
      paint(k === 'all' ? plist : k === 'reels' ? reels : k === 'photos' ? photos : [], k);
    };
  });
  const back = $('#pf-back'); if (back) back.onclick = () => (history.length > 1 ? history.back() : nav('#/feed'));
  const pencil = $('#pf-pencil'); if (pencil) pencil.onclick = () => nav(mine ? '#/edit' : '#/feed');
  const srch = $('#pf-search'); if (srch) srch.onclick = () => { nav('#/feed'); setTimeout(() => { const i = $('#feed-search'); if (i) i.focus(); }, 350); };
  const more = $('#pf-more'); if (more) more.onclick = () => openAppMenu();
  const chev = $('#pf-chev'); if (chev) chev.onclick = () => openAppMenu();
  const pcam = $('#pf-cover-cam'); if (pcam) pcam.onclick = () => {
    if (!mine) return nav('#/edit');
    const f = $('#pf-cover-file'); if (f) f.click();
  };
  const acam = $('#pf-av-cam'); if (acam) acam.onclick = () => {
    if (!mine) return nav('#/edit');
    const f = $('#pf-av-file'); if (f) f.click();
  };
  const cf = $('#pf-cover-file'); if (cf) cf.onchange = (e) => uploadProfileImage(e.target.files[0], 'cover', p.id);
  const af = $('#pf-av-file'); if (af) af.onchange = (e) => uploadProfileImage(e.target.files[0], 'avatar', p.id);
  $$('[data-hl]', v).forEach((b) => { b.onclick = () => openHighlightView((p.highlights || [])[+b.dataset.hl]); });
  const hln = $('#pf-hl-new'); if (hln) hln.onclick = () => openHighlightPicker(p, plist);
  const prim = $('#pf-primary'); if (prim) prim.onclick = () => nav('#/settings');
  const sec = $('#pf-secondary'); if (sec) sec.onclick = () => nav('#/compose');
  const md = $('#pf-more-details'); if (md) md.onclick = () => nav(mine ? '#/edit' : '#/settings');
  const edDetails = () => { if (mine) openDetailsEditor(p); else nav('#/feed'); };
  const edD = $('#pf-edit-details'); if (edD) edD.onclick = edDetails;
  const moreD = $('#pf-more-details'); if (moreD) moreD.onclick = edDetails;
  ['#pf-edit-work', '#pf-edit-edu', '#pf-more-edu'].forEach((sel) => {
    const el = $(sel); if (el) el.onclick = () => nav(mine ? '#/edit' : '#/feed');
  });
  const fb = $('#follow-btn');
  if (fb) fb.onclick = async () => {
    const isF = fb.textContent.trim() === 'متابع';
    fb.disabled = true;
    const res = isF
      ? await sb.from('follows').delete().eq('follower_id', S.me.id).eq('following_id', p.id)
      : await sb.from('follows').insert({ follower_id: S.me.id, following_id: p.id });
    fb.disabled = false;
    if (res.error) return toast('مش قادر أعمل ده دلوقتي');
    fb.textContent = isF ? 'متابعة' : 'متابع';
    fb.className = 'pf-btn ' + (isF ? 'pf-primary' : 'pf-ghost');
  };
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
    <label class="cov-pick" for="cov-file">
      <span class="cov-box" id="cov-holder">${S.me.cover_url ? `<img src="${esc(S.me.cover_url)}" alt="">` : `<span class="cov-empty">${T('أضف صورة غلاف')}</span>`}</span>
      <span class="cov-badge">${icon('camera')}<span>${T('تغيير الغلاف')}</span></span>
    </label>
    <input type="file" accept="image/*" id="cov-file" class="av-file">
    <label class="av-pick" for="av-file">
      <span id="av-holder">${avatar(S.me, 96)}</span>
      <span class="av-badge">${icon('camera')}</span>
      <span class="av-hint">تغيير الصورة</span>
    </label>
    <input type="file" accept="image/*" id="av-file" class="av-file">
    <div class="field"><label>الاسم</label><input class="input" id="e-name" value="${esc(S.me.name)}"></div>
    <div class="field"><label>نبذة عنك</label><textarea class="input" id="e-bio" rows="3" placeholder="اكتب حاجة عن نفسك">${esc(S.me.bio || '')}</textarea></div>
    <div class="err" id="e-err"></div>
    <button class="btn btn-primary btn-block" id="e-save">حفظ</button>
    <button class="btn btn-block btn-danger" id="e-out" style="margin-top:10px">${icon('logout')}<span>تسجيل الخروج</span></button>
  </div>`;
  const applyAvatar = async (file) => {
    if (file.size > 8 * 1024 * 1024) return toast('الصورة كبيرة، الحد 8 ميجا');
    toast('جاري رفع الصورة...');
    const old = S.pending; S.pending = { file, kind: 'img' };
    try {
      const media = await uploadPending();
      const { error } = await sb.from('profiles').update({ avatar_url: media.image_url }).eq('id', S.me.id);
      if (error) throw error;
      S.me.avatar_url = media.image_url;
      const h = $('#av-holder'); if (h) h.innerHTML = avatar(S.me, 96);
      toast('تم تحديث الصورة');
    } catch { toast('الرفع فشل، جرّب صورة أصغر'); }
    S.pending = old;
  };
  const applyCover = async (file) => {
    if (file.size > 12 * 1024 * 1024) return toast('الصورة كبيرة، الحد 12 ميجا');
    toast('جاري رفع الغلاف...');
    const old = S.pending; S.pending = { file, kind: 'img' };
    try {
      const media = await uploadPending();
      const { error } = await sb.from('profiles').update({ cover_url: media.image_url }).eq('id', S.me.id);
      if (error) throw error;
      S.me.cover_url = media.image_url;
      const h = $('#cov-holder'); if (h) h.innerHTML = `<img src="${esc(S.me.cover_url)}" alt="">`;
      toast('تم تحديث الغلاف');
    } catch { toast('الرفع فشل، جرّب صورة أصغر'); }
    S.pending = old;
  };
  $('#cov-file').onchange = (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    if (!/^image\//.test(f.type)) return toast('اختار صورة من المعرض');
    openCropper(f, applyCover, { w: 640, h: 256, ow: 1200, oh: 480, name: 'cover.jpg' });
    e.target.value = '';
  };
  $('#av-file').onchange = (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    if (!/^image\//.test(f.type)) return toast('اختار صورة من المعرض');
    openCropper(f, applyAvatar);
    e.target.value = '';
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
  await hydrateShares(posts || []);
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
function reelHTML(p, following) {
  const cnt = (arr) => (arr && arr[0] && typeof arr[0].count === 'number') ? arr[0].count : 0;
  const st = RX[p.id];
  const isMe = !!(p.author && p.author.id === S.me.id);
  const isF = following ? following.has(p.author.id) : false;
  const saved = isSaved(p.id);
  return `<div class="reel" data-post="${p.id}">
    <video src="${esc(p.video_url)}" playsinline loop muted preload="metadata"></video>
    <div class="reel-grad"></div>
    <div class="reel-side">
      <button class="reel-btn ${st && st.mine ? 'on' : ''}" data-react="${p.id}" aria-label="إعجاب">${icon(st && st.mine ? 'thumb-f' : 'thumb')}<span class="reel-n">${fmtN(st && st.total)}</span></button>
      <button class="reel-btn" data-open="${p.id}" aria-label="تعليق">${icon('comment-o')}<span class="reel-n">${fmtN(cnt(p.comments))}</span></button>
      <button class="reel-btn" data-share="${p.id}" aria-label="مشاركة">${icon('share-o')}<span class="reel-n">${fmtN(p.share_count)}</span></button>
      <button class="reel-btn ${saved ? 'on' : ''}" data-save="${p.id}" aria-label="حفظ">${icon(saved ? 'bookmark-f' : 'bookmark-o')}<span class="reel-n"></span></button>
    </div>
    <div class="reel-bottom">
      <div class="reel-row">
        <a class="reel-av" href="#/u/${p.author.id}">${avatar(p.author, 38)}</a>
        <div class="reel-id">
          <a class="reel-name" href="#/u/${p.author.id}"><span class="ellipsis">${esc(p.author.name)}</span>${p.author.verified ? icon('verified') : ''}</a>
          <span class="reel-sub">${timeAgo(p.created_at)} · <span>مقترح لك</span></span>
        </div>
        ${isMe ? '' : `<button class="reel-follow ${isF ? 'on' : ''}" data-reel-follow="${p.author.id}">${isF ? 'متابع' : 'متابعة'}</button>`}
      </div>
      ${p.body ? `<div class="reel-cap">${esc(p.body)}</div>` : ''}
    </div>
  </div>`;
}
async function screenReels() {
  setAppbar('!<span>الريلز</span>', `<button class="icon-btn" id="rl-menu" aria-label="القائمة">${icon('menu')}</button>`, `<button class="icon-btn" id="rl-search" aria-label="بحث">${icon('search')}</button><button class="icon-btn" id="rl-more" aria-label="المزيد">${icon('more')}</button>`);
  const v = $('#view');
  v.innerHTML = '<div class="reels"><div class="reel skel"></div></div>';
  const { data } = await sb.from('posts').select(POST_SELECT).eq('is_reel', true).not('video_url', 'is', null)
    .order('created_at', { ascending: false }).limit(30);
  await loadReactions((data || []).map((x) => x.id));
  if (!data || !data.length) {
    v.innerHTML = emptyState('video', 'مفيش ريلز لسه', 'اعمل أول ريل من صندوق المنشور في الرئيسية واختار "ريل"');
    return;
  }
  const { data: fol } = await sb.from('follows').select('following_id').eq('follower_id', S.me.id);
  const following = new Set((fol || []).map((x) => x.following_id));
  v.innerHTML = `<div class="reels" id="reels">${data.map((p) => reelHTML(p, following)).join('')}</div>`;
  bindPostList(v);
  $$('[data-reel-follow]', v).forEach((b) => {
    b.onclick = async (e) => {
      e.preventDefault(); e.stopPropagation();
      const uid = b.dataset.reelFollow;
      const on = b.classList.contains('on');
      b.disabled = true;
      const res = on
        ? await sb.from('follows').delete().eq('follower_id', S.me.id).eq('following_id', uid)
        : await sb.from('follows').insert({ follower_id: S.me.id, following_id: uid });
      b.disabled = false;
      if (res.error) return toast('حصل خطأ، جرّب تاني.');
      b.classList.toggle('on', !on);
      b.textContent = on ? 'متابعة' : 'متابع';
      if (on) following.delete(uid); else following.add(uid);
    };
  });
  const rlMenu = $('#rl-menu'); if (rlMenu) rlMenu.onclick = () => openAppMenu();
  const rlSearch = $('#rl-search'); if (rlSearch) rlSearch.onclick = () => { nav('#/feed'); setTimeout(() => { const i = $('#feed-search'); if (i) { window.scrollTo({ top: 0 }); i.focus(); } }, 350); };
  const rlMore = $('#rl-more'); if (rlMore) rlMore.onclick = () => { const r = $$('.reel', v).find((x) => x.getBoundingClientRect().bottom > 120); if (r) openPostMenu(r.dataset.post); };
  const items = $$('.reel', v);
  const io = new IntersectionObserver((ents) => {
    ents.forEach((en) => {
      const vid = en.target.querySelector('video');
      if (!vid) return;
      if (en.isIntersecting && en.intersectionRatio > 0.4) { vid.muted = true; vid.play().catch(() => { }); }
      else { vid.pause(); }
    });
  }, { threshold: [0, 0.6, 1] });
  items.forEach((n) => io.observe(n));
  window.addEventListener('hashchange', () => io.disconnect(), { once: true });
  items.forEach((n) => {
    const vid = n.querySelector('video');
    if (vid) vid.onclick = () => { vid.muted = !vid.muted; if (vid.muted) vid.play().catch(() => { }); };
  });
  const kick = () => {
    const first = (items[0] && items[0].querySelector('video')) || null;
    if (!first) return;
    first.muted = true;
    const p = first.play();
    if (p && p.catch) p.catch(() => { });
  };
  setTimeout(kick, 80);
  setTimeout(kick, 600);
}

/* ---------- screens: messages ---------- */
async function screenMessages() {
  setAppbar('الرسائل', '', themeBtn());
  const v = $('#view');
  v.innerHTML = '<div class="skel" style="height:64px"></div><div class="skel" style="height:64px"></div>';
  const { data, error } = await sb.rpc('my_conversations');
  if (error) { v.innerHTML = emptyState('chat', 'تعذر تحميل المحادثات'); return; }
  if (!data || !data.length) { v.innerHTML = emptyState('chat', 'مفيش محادثات', 'افتح بروفايل أي حد واضغط "رسالة"'); return; }
  v.innerHTML = pushCardHTML() + `<div class="list">${data.map(c => `<a class="list-row ${c.unread ? 'unread' : ''}" href="#/chat/${c.conversation_id}">
      ${avatar({ id: c.peer_id, name: c.peer_name, avatar_url: c.peer_avatar }, 48)}
      <div class="grow"><div class="t">${esc(c.peer_name)}</div><div class="s">${esc(c.last_message || 'ابدأ الكلام')}</div></div>
      <div class="center" style="gap:6px;align-items:flex-end"><span class="time">${timeAgo(c.last_at)}</span>${c.unread ? `<span class="count-pill">${c.unread}</span>` : ''}</div>
    </a>`).join('')}</div>`;  bindPushCard();
}

async function screenChat(cid) {
  const v = $('#view');
  v.innerHTML = '<div class="skel" style="height:300px"></div>';
  const { data: list } = await sb.rpc('my_conversations');
  const conv = (list || []).find(c => c.conversation_id === cid);
  if (!conv) { setAppbar('المحادثة', backBtn('#/messages')); v.innerHTML = emptyState('chat', 'المحادثة مش موجودة'); return; }
  setAppbar(`${avatar({ id: conv.peer_id, name: conv.peer_name, avatar_url: conv.peer_avatar }, 34)}<a href="#/u/${conv.peer_id}" class="ellipsis">${esc(conv.peer_name)}</a>`, backBtn('#/messages'),
    `<button class="icon-btn" id="call-voice" aria-label="${T('مكالمة صوتية')}">${icon('phone')}</button><button class="icon-btn" id="call-video" aria-label="${T('مكالمة فيديو')}">${icon('video')}</button>` + themeBtn());
  v.innerHTML = `<div class="chat-screen">
      <div class="chat-body" id="chat-body"></div>
      <div class="chat-input" id="chat-composer"><input id="m-input" placeholder="اكتب رسالة..."><button class="mic-btn" id="m-mic" aria-label="${T('تسجيل صوتي')}">${icon('mic')}</button><button class="send-btn" id="m-send">${icon('send')}</button></div>
      <div class="rec-bar" id="rec-bar" hidden><span class="rec-dot"></span><span class="rec-t" id="rec-t">0:00</span><span class="grow"></span><button class="rec-x" id="rec-x" aria-label="${T('إلغاء')}">${icon('x')}</button><button class="rec-ok" id="rec-ok" aria-label="${T('إرسال')}">${icon('check')}</button></div>
    </div>`;
  await loadMessages(cid, true);
  sb.rpc('mark_conversation_read', { cid }).then(refreshBadges);
  const send = async () => {
    const inp = $('#m-input'); const body = inp.value.trim(); if (!body) return;
    inp.value = '';
    const { error } = await sb.from('messages').insert({ conversation_id: cid, sender_id: S.me.id, body });
    if (error) return toast('الرسالة مش راضية تتبعت');
    pushSend({ type: 'msg', conv: cid, text: body });
    await loadMessages(cid, true);
  };
  const inp0 = $('#m-input'), micB = $('#m-mic'), sendB = $('#m-send');
  const swapComposer = () => { const has = !!(inp0 && inp0.value.trim()); if (micB) micB.classList.toggle('hidden', has); if (sendB) sendB.classList.toggle('hidden', !has); };
  if (inp0) inp0.addEventListener('input', swapComposer);
  swapComposer();
  const mb2 = $('#m-mic'); if (mb2) mb2.onclick = () => startRec(cid);
  const rx = $('#rec-x'); if (rx) rx.onclick = () => stopRec(true);
  const ro = $('#rec-ok'); if (ro) ro.onclick = () => stopRec(false);
  const peerInfo = { id: conv.peer_id, name: conv.peer_name, avatar_url: conv.peer_avatar };
  const cv = $('#call-voice'); if (cv) cv.onclick = () => startCall(conv.peer_id, 'voice', cid, peerInfo);
  const cvd = $('#call-video'); if (cvd) cvd.onclick = () => startCall(conv.peer_id, 'video', cid, peerInfo);
  $('#m-send').onclick = send;
  $('#m-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
  stopChatPolling();
  S.chatTimer = setInterval(() => { if (route().name === 'chat' && route().arg === cid) loadMessages(cid, false); }, 4000);
}

let lastMsgId = null;
async function loadMessages(cid, forceScroll) {
  const { data } = await sb.from('messages').select('id,sender_id,body,created_at,kind,meta').eq('conversation_id', cid).order('created_at').limit(200);
  const body = $('#chat-body'); if (!body || !data) return;
  const atBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 80;
  body.innerHTML = data.map(m => m.kind === 'call' ? callRowHTML(m) : `<div class="bubble-row ${m.sender_id === S.me.id ? 'me' : ''}">
      ${m.kind === 'voice' ? voiceBubbleHTML(m) : `<div class="msg">${esc(m.body)}</div>`}<span class="msg-time">${clock(m.created_at)}</span></div>`).join('')
    || '<div class="empty"><div class="small">ابدأ الكلام</div></div>';
  bindVoicePlayers(body);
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
      ${segHTML('lang', S.lang || 'ar', [{ v: 'ar', t: 'عربي' }, { v: 'en', t: 'English' }])}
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
      <button class="set-row" id="set-push"><span class="grow">${T('التنبيهات على الجهاز')}</span><span class="set-sub" id="set-push-s"></span></button>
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
      <b class="notranslate">${T('صحبة')}</b>
      <div class="muted small">${L('version')} ${APP_VERSION}</div>
      ${isStandalone()
        ? '<p class="muted small" style="margin-top:10px">التطبيق مثبت على جهازك</p>'
        : `<button class="btn btn-primary btn-block" id="set-install" style="margin-top:12px">${icon('plus')}<span>${L('install')}</span></button>`}
    </div>`;

  $$('[data-seg=appearance]').forEach((b) => b.onclick = () => setAppearance(b.dataset.val));
  $$('[data-seg=lang]').forEach((b) => b.onclick = () => setLang(b.dataset.val));
  $$('[data-pref]').forEach((c) => c.onchange = () => setNotifPref(c.dataset.pref, c.checked));
  paintPushSettings();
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
    if (session) { await loadMe(); startPollers(); syncPush(); handlePushCall(); }
  } catch (e) { }
  setTimeout(() => { const sp = $('#splash'); if (sp) { sp.classList.add('hide'); setTimeout(() => sp.remove(), 400); } }, 500);
  if (!location.hash) location.hash = S.session ? '#/feed' : '#/auth';
  if ('serviceWorker' in navigator) {
    try {
      const mlink = document.querySelector('link[rel=manifest]');
      const build = (mlink && new URL(mlink.href).searchParams.get('v')) || '';
      const reg = await navigator.serviceWorker.register('sw.js?v=' + build, { scope: './', updateViaCache: 'none' });
      reg.update().catch(() => {});
      if (reg.waiting) reg.waiting.postMessage('skipWaiting');
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (nw) nw.addEventListener('statechange', () => {
          if (nw.state === 'installed') nw.postMessage('skipWaiting');
        });
      });
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!window.__swReloaded) { window.__swReloaded = true; location.reload(); }
      });
    } catch (e) { }
  }
  await render();
  startTranslator();
  paintInstall();
  window.addEventListener('hashchange', () => render());
  $$('.tab').forEach(t => t.addEventListener('click', (e) => { e.preventDefault(); nav(t.dataset.nav); }));
  sb.auth.onAuthStateChange((evt) => { if (evt === 'SIGNED_OUT') { S.session = null; S.me = null; nav('#/auth'); } });
})();

/* ---------- avatar cropper ---------- */
function openCropper(file, onDone, opt) {
  opt = opt || {};
  const CW = opt.w || 640, CH = opt.h || 640, OW = opt.ow || 512, OH = opt.oh || 512, FNAME = opt.name || 'avatar.jpg';
  const ov = document.createElement('div');
  ov.className = 'crop-ov';
  ov.innerHTML = `<div class="crop-box">
    <div class="crop-title">${T('اضبط الصورة')}</div>
    <div class="crop-stage" style="aspect-ratio:${CW}/${CH}"><canvas id="crop-canvas" width="${CW}" height="${CH}"></canvas><div class="crop-frame"></div></div>
    <div class="crop-zoomrow"><span class="crop-zico">−</span><input type="range" id="crop-zoom" min="1" max="4" step="0.01" value="1"><span class="crop-zico">+</span></div>
    <div class="crop-actions"><button class="btn btn-ghost" id="crop-cancel">${T('إلغاء')}</button><button class="btn btn-primary" id="crop-ok">${T('تم')}</button></div>
  </div>`;
  document.body.appendChild(ov);
  const cv = ov.querySelector('#crop-canvas'), ctx = cv.getContext('2d');
  const img = new Image();
  let scale = 1, ox = 0, oy = 0, base = 1;
  const clamp = () => {
    const w = img.width * base * scale, h = img.height * base * scale;
    const mx = Math.max(0, (w - cv.width) / 2), my = Math.max(0, (h - cv.height) / 2);
    ox = Math.min(mx, Math.max(-mx, ox)); oy = Math.min(my, Math.max(-my, oy));
  };
  const draw = () => {
    if (!img.width) return;
    clamp();
    const w = img.width * base * scale, h = img.height * base * scale;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, (cv.width - w) / 2 + ox, (cv.height - h) / 2 + oy, w, h);
  };
  img.onload = () => { base = Math.max(cv.width / img.width, cv.height / img.height); draw(); };
  img.src = URL.createObjectURL(file);
  ov.querySelector('#crop-zoom').oninput = (e) => { scale = parseFloat(e.target.value) || 1; draw(); };
  let drag = null;
  cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, ox, oy }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = cv.getBoundingClientRect(), k = cv.width / r.width;
    ox = drag.ox + (e.clientX - drag.x) * k; oy = drag.oy + (e.clientY - drag.y) * k; draw();
  });
  const endDrag = () => { drag = null; };
  cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
  const close = () => ov.remove();
  ov.querySelector('#crop-cancel').onclick = close;
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  ov.querySelector('#crop-ok').onclick = () => {
    const out = document.createElement('canvas'); out.width = OW; out.height = OH;
    out.getContext('2d').drawImage(cv, 0, 0, OW, OH);
    out.toBlob((b) => {
      close();
      if (b) onDone(new File([b], FNAME, { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.9);
  };
}


/* ================= voice notes ================= */
var REC = null;
var VN_BARS = [38, 62, 45, 78, 55, 88, 42, 66, 92, 50, 72, 40, 84, 58, 96, 46, 68, 52, 80, 44, 74, 60, 86, 48, 64, 90, 54, 70];

function voiceBars() {
  return VN_BARS.map((h) => `<i style="height:${h}%"></i>`).join('');
}
function voiceBubbleHTML(m) {
  const meta = m.meta || {};
  const url = meta.u || '';
  const dur = meta.d || 0;
  return `<div class="msg msg-voice vn" data-url="${esc(url)}">
      <button class="vn-play" aria-label="${T('تشغيل')}"><span class="vn-i-play">${icon('play')}</span><span class="vn-i-pause">${icon('pause')}</span></button>
      <div class="vn-wave"><div class="vn-bars">${voiceBars()}</div><div class="vn-on" style="width:0%"><div class="vn-bars vn-bars-fixed">${voiceBars()}</div></div></div>
      <span class="vn-dur">${fmtDur(dur)}</span>
      <audio preload="metadata" src="${esc(url)}"></audio>
    </div>`;
}
function bindVoicePlayers(root) {
  (root || document).querySelectorAll('.vn').forEach((el) => {
    const a = el.querySelector('audio');
    if (!a) return;
    const on = el.querySelector('.vn-on');
    const play = el.querySelector('.vn-play');
    a.addEventListener('timeupdate', () => {
      const d = a.duration && isFinite(a.duration) ? a.duration : (parseFloat(el.dataset.dur) || 0);
      if (on) on.style.width = (d ? Math.min(100, (a.currentTime / d) * 100) : 0) + '%';
    });
    a.addEventListener('ended', () => { el.classList.remove('playing'); if (on) on.style.width = '0%'; });
    if (play) play.onclick = () => {
      document.querySelectorAll('.vn audio').forEach((o) => { if (o !== a) { o.pause(); o.currentTime = 0; const p = o.closest('.vn'); if (p) { p.classList.remove('playing'); const w = p.querySelector('.vn-on'); if (w) w.style.width = '0%'; } } });
      if (a.paused) { a.play().catch(() => { }); el.classList.add('playing'); }
      else { a.pause(); el.classList.remove('playing'); }
    };
  });
}

async function startRec(cid) {
  if (!navigator.mediaDevices || !window.MediaRecorder) { toast(T('التسجيل مش مدعوم في المتصفح ده')); return; }
  if (REC) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const mr = new MediaRecorder(stream);
    const chunks = [];
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    mr.onstop = () => { const dur = Math.max(1, Math.round((Date.now() - REC.t0) / 1000)); const mime = mr.mimeType || 'audio/webm'; const cancel = REC.cancel; REC = null; paintRec(false); if (cancel) return; sendVoice(cid, chunks, mime, dur); };
    mr.start();
    REC = { mr, chunks, stream, t0: Date.now(), cid, cancel: false, timer: null };
    paintRec(true);
  } catch (e) { toast(T('مش قادر أفتح المايك')); }
}
function paintRec(on) {
  const bar = document.getElementById('rec-bar');
  const comp = document.getElementById('chat-composer');
  if (bar) bar.hidden = !on;
  if (comp) comp.hidden = !!on;
  if (!on) { if (REC && REC.timer) clearInterval(REC.timer); const t = document.getElementById('rec-t'); if (t) t.textContent = '0:00'; return; }
  const t = document.getElementById('rec-t');
  if (t) t.textContent = '0:00';
  if (REC) {
    REC.timer = setInterval(() => { if (!REC) return; const el = (Date.now() - REC.t0) / 1000; const e = document.getElementById('rec-t'); if (e) e.textContent = fmtDur(el); if (el >= 300) stopRec(false); }, 250);
  }
}
function stopRec(cancel) {
  if (!REC) return;
  REC.cancel = !!cancel;
  try { REC.mr.stop(); } catch (e) { }
  try { REC.stream.getTracks().forEach((t) => t.stop()); } catch (e) { }
}

async function sendVoice(cid, chunks, mime, dur) {
  if (!chunks || !chunks.length) { toast(T('مفيش صوت اتسجل')); return; }
  const blob = new Blob(chunks, { type: mime });
  const ext = /mp4|m4a|aac/i.test(mime) ? 'm4a' : /ogg/i.test(mime) ? 'ogg' : 'webm';
  const path = `${S.me.id}/voice-${Date.now()}.${ext}`;
  toast(T('جاري الإرسال...'));
  const { error } = await sb.storage.from('social').upload(path, blob, { contentType: mime, upsert: false });
  if (error) { toast(T('الرفع فشل')); return; }
  const { data } = sb.storage.from('social').getPublicUrl(path);
  const body = '🎤 ' + fmtDur(dur);
  const ins = await sb.from('messages').insert({ conversation_id: cid, sender_id: S.me.id, body, kind: 'voice', meta: { u: data.publicUrl, d: dur, m: mime } });
  if (!ins || !ins.error) pushSend({ type: 'msg', conv: cid, text: '🎤' });
  if (ins.error) { toast(T('الرسالة مش راضية تتبعت')); return; }
  await loadMessages(cid, true);
}

/* ================= calls: WebRTC over Supabase realtime broadcast ================= */
var CALL = null, RING = null;
var CALL_ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }] };

function callS() {
  if (!CALL) CALL = {
    state: 'idle', id: null, kind: 'voice', peer: null, convId: null, role: null,
    ch: null, ringCh: null, pc: null, local: null, remote: null, offer: null,
    startedAt: 0, timer: null, ringTimer: null, ac: null, timeout: null,
    muted: false, camOff: false, facing: 'user', speaker: false, lastStatus: null
  };
  return CALL;
}
function fmtDur(s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function callLabel(kind, status) {
  if (status === 'answered') return T(kind === 'video' ? 'مكالمة فيديو' : 'مكالمة صوتية');
  if (status === 'declined') return T('مكالمة مرفوضة');
  if (status === 'canceled') return T('مكالمة ملغية');
  if (status === 'failed') return T('مكالمة فشلت');
  return T('مكالمة فائتة');
}

async function startRing() {
  if (!S.me || RING) return;
  try {
    RING = sb.channel('ring:' + S.me.id);
    RING.on('broadcast', { event: 'invite' }, (m) => onCallInvite(m.payload || {}));
    await RING.subscribe();
  } catch (e) { }
}
function stopRing() { try { if (RING) sb.removeChannel(RING); } catch (e) { } RING = null; }

async function joinCallCh(id) {
  const s = callS();
  if (s.ch) return s.ch;
  const ch = sb.channel('call:' + id);
  ch.on('broadcast', { event: 'offer' }, (m) => {
    const s2 = callS();
    if (s2.role !== 'callee') return;
    if (m && m.payload && m.payload.sdp) s2.offer = m.payload.sdp;
    if (s2.onOffer) s2.onOffer();
  });
  ch.on('broadcast', { event: 'need-offer' }, () => {
    const s2 = callS();
    if (s2.role === 'caller' && s2.pc && s2.pc.localDescription) {
      try { ch.send({ type: 'broadcast', event: 'offer', payload: { sdp: s2.pc.localDescription } }); } catch (e) { }
    }
  });
  ch.on('broadcast', { event: 'answer' }, (m) => onCallAnswer(m.payload || {}));
  ch.on('broadcast', { event: 'decline' }, () => { if (s.role === 'caller') finishCall('declined'); });
  ch.on('broadcast', { event: 'busy' }, () => { if (s.role === 'caller') finishCall('declined'); });
  ch.on('broadcast', { event: 'end' }, () => { if (s.role === 'callee' || s.state === 'active' || s.state === 'outgoing') finishCall(s.state === 'active' ? 'answered' : 'canceled'); });
  await new Promise((res) => { ch.subscribe((st) => { if (st === 'SUBSCRIBED') res(); }); setTimeout(res, 4000); });
  s.ch = ch;
  return ch;
}
function sendCall(event, payload) { try { callS().ch && callS().ch.send({ type: 'broadcast', event, payload }); } catch (e) { } }

async function waitIce(pc, ms) {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise((res) => {
    const t = setTimeout(res, ms || 2600);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
  });
}

async function getLocalMedia(kind) {
  const s = callS();
  const c = kind === 'video'
    ? { audio: { echoCancellation: true, noiseSuppression: true }, video: { facingMode: s.facing || 'user', width: { ideal: 1280 }, height: { ideal: 720 } } }
    : { audio: { echoCancellation: true, noiseSuppression: true }, video: false };
  s.local = await navigator.mediaDevices.getUserMedia(c);
  return s.local;
}

function makePC() {
  const s = callS();
  const pc = new RTCPeerConnection(CALL_ICE);
  s.pc = pc;
  if (s.local) s.local.getTracks().forEach((t) => pc.addTrack(t, s.local));
  pc.ontrack = (e) => { s.remote = (e.streams && e.streams[0]) || s.remote; attachRemote(); };
  pc.oniceconnectionstatechange = () => {
    const st = pc.iceConnectionState;
    if (st === 'failed' && s.state === 'active') { toast(T('الاتصال اتقطع')); finishCall('answered'); }
  };
  return pc;
}

function attachRemote() {
  const s = callS();
  const v = document.getElementById('call-remote-v');
  if (v && s.remote) { try { v.srcObject = s.remote; v.play().catch(() => { }); } catch (e) { } }
  const sv = document.getElementById('call-self-v');
  if (sv && s.local) { try { sv.srcObject = s.local; sv.play().catch(() => { }); } catch (e) { } }
}

/* ---- caller ---- */
async function startCall(peerId, kind, convId, peer) {
  const s = callS();
  if (s.state !== 'idle') { toast(T('فيه مكالمة شغالة')); return; }
  Object.assign(s, { state: 'outgoing', role: 'caller', kind, peer: peer || { id: peerId, name: '' }, convId, id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), muted: false, camOff: false, startedAt: 0 });
  paintCall();
  try { await joinCallCh(s.id); } catch (e) { }
  try { await getLocalMedia(kind); } catch (e) { toast(T('مش قادر أفتح المايك')); finishCall('failed'); return; }
  paintCall();
  try {
    const pc = makePC();
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitIce(pc);
    const payload = {
      callId: s.id, kind, convId,
      from: { id: S.me.id, name: S.me.name, avatar_url: S.me.avatar_url || null },
      sdp: pc.localDescription
    };
    const rc = sb.channel('ring:' + peerId);
    await new Promise((res) => { rc.subscribe((st) => { if (st === 'SUBSCRIBED') res(); }); setTimeout(res, 4000); });
    s.ringCh = rc;
    rc.send({ type: 'broadcast', event: 'invite', payload });
    pushSend({ type: 'call', conv: convId, call: s.id, kind });
    s.timeout = setTimeout(() => { if (s.state === 'outgoing') finishCall('missed'); }, 38000);
  } catch (e) { finishCall('failed'); }
}

/* ---- callee ---- */
async function onCallInvite(p) {
  const s = callS();
  if (!p || !p.callId || !p.from) return;
  if (p.from.id === (S.me && S.me.id)) return;
  if (s.state !== 'idle') {
    try {
      const ch = sb.channel('call:' + p.callId);
      await new Promise((res) => { ch.subscribe((st) => { if (st === 'SUBSCRIBED') res(); }); setTimeout(res, 3000); });
      ch.send({ type: 'broadcast', event: 'busy', payload: {} });
      setTimeout(() => { try { sb.removeChannel(ch); } catch (e) { } }, 1500);
    } catch (e) { }
    return;
  }
  Object.assign(s, { state: 'incoming', role: 'callee', kind: p.kind || 'voice', peer: p.from, convId: p.convId, id: p.callId, offer: p.sdp, muted: false, camOff: false, startedAt: 0 });
  paintCall();
  ringStart();
  if (navigator.vibrate) { try { navigator.vibrate([600, 400, 600, 400, 600]); } catch (e) { } }
  s.timeout = setTimeout(() => { if (s.state === 'incoming') finishCall('missed'); }, 38000);
}

async function acceptCall() {
  const s = callS();
  if (s.state !== 'incoming') return;
  stopRingtone();
  clearTimeout(s.timeout);
  closeCallNotif(s.id);
  s.state = 'connecting';
  paintCall();
  try { await joinCallCh(s.id); } catch (e) { }
  if (!s.offer) {
    const got = await waitForOffer(6500);
    if (!got) { toast(T('المكالمة خلصت')); try { sendCall('decline', {}); } catch (e) { } cleanupCall(); return; }
  }
  try { await getLocalMedia(s.kind); } catch (e) { toast(T('مش قادر أفتح المايك')); sendCall('decline', {}); finishCall('declined'); return; }
  try {
    const pc = makePC();
    await pc.setRemoteDescription(new RTCSessionDescription(s.offer));
    const ans = await pc.createAnswer();
    await pc.setLocalDescription(ans);
    await waitIce(pc);
    sendCall('answer', { sdp: pc.localDescription });
    paintCall();
    s.startedAt = Date.now();
    s.state = 'active';
    startTimer();
    paintCall();
  } catch (e) { sendCall('decline', {}); finishCall('failed'); }
}

async function onCallAnswer(p) {
  const s = callS();
  if (s.role !== 'caller' || !s.pc || !p.sdp) return;
  try {
    await s.pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
    s.state = 'active';
    s.startedAt = Date.now();
    clearTimeout(s.timeout);
    startTimer();
    paintCall();
  } catch (e) { finishCall('failed'); }
}

function startTimer() {
  const s = callS();
  clearInterval(s.timer);
  s.timer = setInterval(() => {
    const el = document.getElementById('call-timer');
    if (el && s.startedAt) el.textContent = fmtDur((Date.now() - s.startedAt) / 1000);
  }, 1000);
}

async function finishCall(status) {
  const s = callS();
  if (s.state === 'idle') return;
  const dur = s.startedAt ? Math.round((Date.now() - s.startedAt) / 1000) : 0;
  const final = status || (s.state === 'active' ? 'answered' : 'missed');
  const wasCaller = s.role === 'caller';
  const convId = s.convId, kind = s.kind, callId = s.id;
  if (wasCaller && convId) writeCallRecord(convId, kind, final, dur);
  if (wasCaller && convId && callId) pushSend({ type: final === 'missed' ? 'missed' : 'cancel', conv: convId, call: callId, kind });
  if (!(final === 'declined' && !wasCaller)) sendCall('end', { status: final });
  cleanupCall();
}

async function writeCallRecord(convId, kind, status, dur) {
  const body = callLabel(kind, status) + (status === 'answered' && dur ? ' · ' + fmtDur(dur) : '');
  try {
    await sb.from('messages').insert({ conversation_id: convId, sender_id: S.me.id, body, kind: 'call', meta: { k: kind, s: status, d: dur } });
  } catch (e) { }
  const r = route();
  if (r.name === 'chat' && r.arg === convId) loadMessages(convId, true);
}

function cleanupCall() {
  const s = callS();
  if (s.id) closeCallNotif(s.id);
  stopRingtone();
  clearInterval(s.timer); clearTimeout(s.timeout);
  try { s.local && s.local.getTracks().forEach((t) => t.stop()); } catch (e) { }
  try { s.pc && s.pc.close(); } catch (e) { }
  try { s.ch && sb.removeChannel(s.ch); } catch (e) { }
  try { s.ringCh && sb.removeChannel(s.ringCh); } catch (e) { }
  const layer = document.getElementById('call-layer');
  if (layer) { layer.classList.remove('on'); layer.innerHTML = ''; }
  Object.assign(s, { state: 'idle', id: null, peer: null, convId: null, role: null, ch: null, ringCh: null, pc: null, local: null, remote: null, offer: null, startedAt: 0, timer: null, timeout: null, muted: false, camOff: false, speaker: false, onOffer: null, autoAccept: false });
}

/* ---- ringtone ---- */
function ringStart() {
  const s = callS();
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    s.ac = new AC();
    try { s.ac.resume(); } catch (e) { }
    const beep = () => {
      if (!s.ac) return;
      try {
        const o = s.ac.createOscillator(), g = s.ac.createGain();
        o.type = 'sine'; o.frequency.value = 900;
        o.connect(g); g.connect(s.ac.destination);
        const t = s.ac.currentTime;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16, t + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
        o.start(t); o.stop(t + 0.6);
      } catch (e) { }
    };
    beep();
    s.ringTimer = setInterval(beep, 1500);
  } catch (e) { }
}
function stopRingtone() {
  const s = callS();
  clearInterval(s.ringTimer); s.ringTimer = null;
  try { s.ac && s.ac.close(); } catch (e) { }
  s.ac = null;
  try { navigator.vibrate && navigator.vibrate(0); } catch (e) { }
}

/* ---- UI ---- */
function callAvatarHTML(peer) {
  const url = peer && peer.avatar_url;
  if (url) return `<span class="call-avatar"><img src="${esc(url)}" alt=""></span>`;
  const n = ((peer && peer.name) || '?').trim();
  return `<span class="call-avatar"><span class="ph">${esc(n.charAt(0) || '?')}</span></span>`;
}

function paintCall() {
  const s = callS();
  let layer = document.getElementById('call-layer');
  if (!layer) { layer = document.createElement('div'); layer.id = 'call-layer'; document.body.appendChild(layer); }
  if (s.state === 'idle') { layer.classList.remove('on'); layer.innerHTML = ''; return; }
  layer.classList.add('on');
  const who = esc((s.peer && s.peer.name) || '');
  const kindTxt = T(s.kind === 'video' ? 'مكالمة فيديو' : 'مكالمة صوتية');

  if (s.state === 'incoming') {
    layer.innerHTML = `<div class="call-screen">
      <div class="call-top">${callAvatarHTML(s.peer)}<div class="call-name">${who}</div>
        <div class="call-sub">${T(s.kind === 'video' ? 'مكالمة فيديو واردة' : 'مكالمة صوتية واردة')}</div></div>
      <div class="call-acts">
        <button class="call-btn no" id="c-decline" aria-label="${T('رفض')}">${icon('hangup')}</button>
        <button class="call-btn ok" id="c-accept" aria-label="${T('قبول')}">${icon(s.kind === 'video' ? 'video' : 'phone')}</button>
      </div>
    </div>`;
    document.getElementById('c-accept').onclick = acceptCall;
    document.getElementById('c-decline').onclick = () => { sendCall('decline', {}); finishCall('declined'); };
    return;
  }

  if (s.state === 'outgoing') {
    layer.innerHTML = `<div class="call-screen">
      <div class="call-top">${callAvatarHTML(s.peer)}<div class="call-name">${who}</div>
        <div class="call-sub" id="call-status">${T('جاري الاتصال...')}</div></div>
      <div class="call-acts"><button class="call-btn no" id="c-end" aria-label="${T('إنهاء')}">${icon('hangup')}</button></div>
    </div>`;
    document.getElementById('c-end').onclick = () => finishCall('canceled');
    return;
  }

  if (s.state === 'connecting') {
    layer.innerHTML = `<div class="call-screen"><div class="call-top">${callAvatarHTML(s.peer)}
      <div class="call-name">${who}</div><div class="call-sub">${T('جاري الاتصال...')}</div></div>
      <div class="call-acts"><button class="call-btn no" id="c-end">${icon('hangup')}</button></div></div>`;
    document.getElementById('c-end').onclick = () => finishCall('canceled');
    return;
  }

  // active
  const video = s.kind === 'video';
  layer.innerHTML = `
    ${video ? `<div class="call-remote"><video id="call-remote-v" autoplay playsinline></video></div>
      <div class="call-self"><video id="call-self-v" autoplay playsinline muted></video></div>`
      : `<div class="call-screen call-voice"><div class="call-top">${callAvatarHTML(s.peer)}
         <div class="call-name">${who}</div><div class="call-sub" id="call-timer">0:00</div></div>
         <video id="call-remote-v" autoplay playsinline style="position:absolute;width:1px;height:1px;opacity:0"></video></div>`}
    <div class="call-hud">
      ${video ? `<div class="call-name" style="font-size:17px">${who}</div><div class="call-timer" id="call-timer">0:00</div>` : ''}
      <div class="call-ctrls">
        <button class="call-btn ${s.muted ? 'off' : ''}" id="c-mute" aria-label="${T('كتم')}">${icon(s.muted ? 'mic-off' : 'mic')}</button>
        ${video ? `<button class="call-btn ${s.camOff ? 'off' : ''}" id="c-cam" aria-label="${T('الكاميرا')}">${icon('camera')}</button>
        <button class="call-btn" id="c-flip" aria-label="${T('قلب الكاميرا')}">${icon('flip')}</button>` : ''}
        <button class="call-btn ${s.speaker ? 'off' : ''}" id="c-spk" aria-label="${T('السماعة')}">${icon('speaker')}</button>
        <button class="call-btn no" id="c-end" aria-label="${T('إنهاء')}">${icon('hangup')}</button>
      </div>
    </div>`;
  attachRemote();
  document.getElementById('c-end').onclick = () => finishCall('answered');
  document.getElementById('c-mute').onclick = () => {
    s.muted = !s.muted;
    try { s.local && s.local.getAudioTracks().forEach((t) => { t.enabled = !s.muted; }); } catch (e) { }
    paintCall();
  };
  const camB = document.getElementById('c-cam');
  if (camB) camB.onclick = () => {
    s.camOff = !s.camOff;
    try { s.local && s.local.getVideoTracks().forEach((t) => { t.enabled = !s.camOff; }); } catch (e) { }
    paintCall();
  };
  const flipB = document.getElementById('c-flip');
  if (flipB) flipB.onclick = flipCamera;
  document.getElementById('c-spk').onclick = toggleSpeaker;
}

async function flipCamera() {
  const s = callS();
  if (s.kind !== 'video' || !s.pc) return;
  s.facing = s.facing === 'user' ? 'environment' : 'user';
  try {
    const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: s.facing }, audio: false });
    const nt = st.getVideoTracks()[0];
    const sender = s.pc.getSenders().find((x) => x.track && x.track.kind === 'video');
    if (sender && nt) await sender.replaceTrack(nt);
    s.local.getVideoTracks().forEach((t) => t.stop());
    s.local.removeTrack(s.local.getVideoTracks()[0]);
    s.local.addTrack(nt);
    const sv = document.getElementById('call-self-v');
    if (sv) { sv.srcObject = s.local; sv.play().catch(() => { }); }
  } catch (e) { }
}

async function toggleSpeaker() {
  const s = callS();
  s.speaker = !s.speaker;
  const v = document.getElementById('call-remote-v');
  try {
    if (v && v.setSinkId) {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outs = devices.filter((d) => d.kind === 'audiooutput');
      if (outs.length > 1) {
        const pick = s.speaker ? (outs.find((d) => /speaker|default/i.test(d.label)) || outs[0]) : outs.find((d) => /earpiece|headset/i.test(d.label));
        if (pick) await v.setSinkId(pick.deviceId);
      }
    } else if (v) {
      v.volume = s.speaker ? 1 : 0.7;
    }
  } catch (e) { }
  paintCall();
}

function callRowHTML(m) {
  const meta = m.meta || {};
  const k = meta.k || 'voice', st = meta.s || 'answered', d = meta.d || 0;
  const label = callLabel(k, st) + (st === 'answered' && d ? ' · ' + fmtDur(d) : '');
  const missed = st !== 'answered';
  return `<div class="call-row ${missed ? 'missed' : ''}">${icon(k === 'video' ? 'video' : 'phone')}<span>${esc(label)}</span><span class="call-row-t">${clock(m.created_at)}</span></div>`;
}

/* ---------- web push: call + message alerts outside the app ---------- */
const PUSH_ON_KEY = 'sohba_push_on';
const PUSH_GAP = {};
const pushSupported = () => ('serviceWorker' in navigator) && ('PushManager' in window) && ('Notification' in window);

function b64uToU8(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const b = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
}
async function pushReg() { try { return await navigator.serviceWorker.ready; } catch (e) { return null; } }

async function pushSubscribeRow() {
  const reg = await pushReg();
  if (!reg) return null;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToU8(CFG.vapid) });
  const j = sub.toJSON();
  const row = { user_id: S.me.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: (navigator.userAgent || '').slice(0, 180), lang: S.lang || 'ar' };
  const { error } = await sb.from('push_subs').upsert(row, { onConflict: 'endpoint' });
  if (error) return null;
  return sub;
}

async function enablePush() {
  if (!pushSupported()) { toast(T('المتصفح ده مش بيدعم التنبيهات')); return false; }
  let perm = Notification.permission;
  if (perm === 'default') { try { perm = await Notification.requestPermission(); } catch (e) { perm = 'denied'; } }
  if (perm !== 'granted') { toast(T('التنبيهات مقفولة من إعدادات المتصفح. افتح إعدادات الموقع وفعّل التنبيهات.')); return false; }
  try {
    const sub = await pushSubscribeRow();
    if (!sub) { toast(T('مش قادر أشغّل التنبيهات')); return false; }
    localStorage.setItem(PUSH_ON_KEY, '1');
    toast(T('التنبيهات شغالة'));
    return true;
  } catch (e) { toast(T('مش قادر أشغّل التنبيهات')); return false; }
}

async function syncPush() {
  try {
    if (!pushSupported() || Notification.permission !== 'granted' || !S.me) return;
    const reg = await pushReg();
    if (!reg) return;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    const j = sub.toJSON();
    await sb.from('push_subs').upsert({ user_id: S.me.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: (navigator.userAgent || '').slice(0, 180), lang: S.lang || 'ar' }, { onConflict: 'endpoint' });
  } catch (e) { }
}

async function pushSend(body) {
  try {
    if (!body || !body.conv || !S.me) return;
    if (body.type === 'msg') { const t = Date.now(); if (PUSH_GAP[body.conv] && t - PUSH_GAP[body.conv] < 6000) return; PUSH_GAP[body.conv] = t; }
    const { data: { session } } = await sb.auth.getSession();
    const tok = session && session.access_token;
    if (!tok) return;
    await fetch(CFG.url + '/functions/v1/push', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + tok, apikey: CFG.anon, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch (e) { }
}

function pushCardHTML() {
  try {
    if (!pushSupported() || Notification.permission !== 'default') return '';
    if (localStorage.getItem(PUSH_ON_KEY) === '1') return '';
  } catch (e) { return ''; }
  return `<div class="push-card" id="push-card">
    <span class="push-ic">${icon('bell')}</span>
    <div class="grow"><b>${T('خلّي صحبة تنبّهك')}</b><span class="push-sub">${T('عشان تعرف لو حد اتصل أو بعتلك رسالة وانت برّه التطبيق.')}</span></div>
    <button class="push-on" id="push-on">${T('تشغيل')}</button>
  </div>`;
}
function bindPushCard() {
  const b = document.getElementById('push-on');
  if (!b) return;
  b.onclick = async () => {
    b.disabled = true;
    const ok = await enablePush();
    const c = document.getElementById('push-card');
    if (ok && c) c.remove(); else b.disabled = false;
  };
}
function paintPushSettings() {
  const el = document.getElementById('set-push-s');
  if (!el) return;
  if (!pushSupported()) { el.textContent = T('مش مدعومة هنا'); return; }
  const p = Notification.permission;
  el.textContent = p === 'granted' ? T('مفعّلة') : p === 'denied' ? T('مقفولة من المتصفح') : T('تشغيل');
  const row = document.getElementById('set-push');
  if (row) row.onclick = async () => { await enablePush(); paintPushSettings(); };
}

async function closeCallNotif(id) {
  try {
    const reg = await pushReg();
    if (!reg || !reg.getNotifications) return;
    const ns = await reg.getNotifications({ tag: 'call-' + id });
    ns.forEach((n) => n.close());
  } catch (e) { }
}

function pushCallParams() {
  try {
    const q = new URLSearchParams(location.search || '');
    const call = q.get('call');
    if (!call) return null;
    return { call, conv: q.get('conv') || '', kind: q.get('kind') === 'video' ? 'video' : 'voice', act: q.get('act') || 'accept', from: q.get('from') || '', name: q.get('name') || '' };
  } catch (e) { return null; }
}

function waitForOffer(ms) {
  const s = callS();
  return new Promise((res) => {
    if (s.offer) return res(true);
    let done = false;
    const fin = (v) => { if (done) return; done = true; clearTimeout(t); s.onOffer = null; res(v); };
    const t = setTimeout(() => fin(false), ms);
    s.onOffer = () => fin(true);
    try { s.ch && s.ch.send({ type: 'broadcast', event: 'need-offer', payload: {} }); } catch (e) { }
  });
}

async function handlePushCall() {
  const p = pushCallParams();
  if (!p || !p.conv) return;
  try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { }
  const s = callS();
  if (s.state !== 'idle') return;
  if (p.act === 'decline') {
    try { await joinCallCh(p.call); sendCall('decline', {}); } catch (e) { }
    setTimeout(() => cleanupCall(), 900);
    return;
  }
  Object.assign(s, { state: 'incoming', role: 'callee', kind: p.kind, peer: { id: p.from, name: p.name }, convId: p.conv, id: p.call, offer: null, muted: false, camOff: false, startedAt: 0, autoAccept: true });
  paintCall();
  ringStart();
  if (navigator.vibrate) { try { navigator.vibrate([600, 400, 600, 400, 600]); } catch (e) { } }
  s.timeout = setTimeout(() => { if (s.state === 'incoming') finishCall('missed'); }, 38000);
  try { await joinCallCh(p.call); } catch (e) { }
  acceptCall();
}
