require('dotenv').config();

const fs = require('fs');
const path = require('path');
const http = require('http');
const { Telegraf, Markup, session } = require('telegraf');

// ==================================
// RENDER UCHUN HTTP PORT
// ==================================

const PORT = process.env.PORT || 3000;

http
    .createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bot ishlayapti');
    })
    .listen(PORT, '0.0.0.0', () => console.log(`HTTP server: ${PORT}-port`));

const BOT_TOKEN = process.env.BOT_TOKEN;
const AMOCRM_DOMAIN = process.env.AMOCRM_DOMAIN;
const AMOCRM_TOKEN = process.env.AMOCRM_TOKEN;
const USERS_FILE = path.join(__dirname, 'users.json');
const WELCOME_IMAGE = path.join(__dirname, 'welcome.jpg');
const VIDEOS_DIR = path.join(__dirname, 'videolar');

const OFFICE_LOCATION = { latitude: 41.271118, longitude: 69.209594 };
const CONSTRUCTION_LOCATION = { latitude: 41.228319, longitude: 69.231066 };

const COMPLETED_OBJECTS_VIDEOS = [
    {
        title: '1-video (Instagram Reel)',
        url: 'https://www.instagram.com/reel/DdocUv7IagI/?knvt=MThxb3FtajFyejJtcQ=='
    },
    {
        title: '2-video (Instagram Reel)',
        url: 'https://www.instagram.com/reel/DdjPz0XoFCK/?avpt=MW1hcmJudmZiZXhydw=='
    }
];

if (!BOT_TOKEN) {
    console.error('❌ BOT_TOKEN topilmadi! .env faylini tekshiring.');
    process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);

// ==================================
// USERS.JSON SAQLASH
// ==================================

function ensureUsersFile() {
    if (!fs.existsSync(USERS_FILE)) {
        fs.writeFileSync(USERS_FILE, '[]', 'utf8');
    }
}

function loadUsers() {
    ensureUsersFile();

    const data = fs.readFileSync(USERS_FILE, 'utf8');

    if (!data.trim()) return [];

    const users = JSON.parse(data);

    if (!Array.isArray(users)) {
        throw new Error('users.json massiv bo‘lishi kerak!');
    }

    return users;
}

function saveUser(data) {
    if (data.id == null) {
        throw new Error('Foydalanuvchi ID topilmadi!');
    }

    const users = loadUsers();
    const index = users.findIndex(u => String(u.id) === String(data.id));
    const old = index >= 0 ? users[index] : {};

    const user = {
        ...old,
        ...data,
        id: data.id,
        createdAt: old.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };

    if (index >= 0) {
        users[index] = user;
    } else {
        users.push(user);
    }

    const temp = `${USERS_FILE}.${process.pid}.tmp`;

    fs.writeFileSync(temp, JSON.stringify(users, null, 2), 'utf8');
    fs.renameSync(temp, USERS_FILE);

    console.log('✅ SAQLANDI:', user);

    return user;
}

function getUser(id) {
    return loadUsers().find(u => String(u.id) === String(id)) || {};
}

// ==================================
// CRM
// ==================================

async function amoRequest(url, body) {
    const res = await fetch(`https://${AMOCRM_DOMAIN}${url}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${AMOCRM_TOKEN}`
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000)
    });

    const text = await res.text();

    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text}`);

    return JSON.parse(text);
}

async function sendToCRM(user) {
    if (!AMOCRM_DOMAIN || !AMOCRM_TOKEN) {
        console.error('❌ CRM: .env da AMOCRM_DOMAIN yoki AMOCRM_TOKEN yo‘q');
        return;
    }

    try {
        const [lead] = await amoRequest('/api/v4/leads/complex', [{
            name: `Ko‘rik: ${user.name}`,
            _embedded: {
                contacts: [{
                    first_name: user.ism,
                    last_name: user.familiya,
                    custom_fields_values: [{
                        field_code: 'PHONE',
                        values: [{ value: user.phone, enum_code: 'MOB' }]
                    }]
                }]
            }
        }]);

        await amoRequest(`/api/v4/leads/${lead.id}/notes`, [{
            note_type: 'common',
            params: {
                text: `Xona: ${user.rooms}\nSana: ${user.visitDate}\nVaqt: ${user.visitTime}\nTil: ${user.lang || 'uz'}`
            }
        }]);

        console.log('✅ CRM ga yuborildi, sdelka ID:', lead.id);
    } catch (error) {
        console.error('❌ CRM XATOSI:', error.message);
    }
}

// ==================================
// SESSION
// ==================================

bot.use(session({
    defaultSession: () => ({})
}));

bot.use((ctx, next) => {
    console.log('📩 Xabar:', ctx.message?.text || ctx.updateType);
    return next();
});

// ==================================
// TILLAR
// ==================================

const LANG_BTN = '🌐 Til / Язык';

const T = {
    uz: {
        menu: [
            ['📅 Ko‘rik belgilash', '🏗 Topshirilgan obyektlar'],
            ['🏢 Ofis lokatsiyasi', '🚧 Qurilish lokatsiyasi'],
            ['📞 Operator bilan aloqa', 'ℹ️ Bosh sahifa'],
            [LANG_BTN]
        ],
        welcome: 'Assalomu alaykum! 👋\n\nStar House Residence botiga xush kelibsiz!',
        askName: '👤 Ism va familiyangizni yozing:\nMasalan: Ali Valiyev',
        badName: '❌ Ism va familiyangizni to‘liq yozing.\nMasalan: Ali Valiyev',
        askPhone: '📱 Telefon raqamingizni yuboring:',
        sendPhone: '📱 Raqamni yuborish',
        badPhone: '❌ Raqam noto‘g‘ri.\nMasalan: +998901234567',
        ownPhone: '❌ O‘zingizning raqamingizni yuboring.',
        pressStart: 'Avval /start tugmasini bosing.',
        saved: '✅ Ma’lumotlaringiz saqlandi!',
        error: '❌ Saqlashda xatolik!',
        askRooms: '🏠 Necha xonali uy kerak?',
        room: n => `${n} xonali`,
        askDate: '📅 Ko‘rik sanasini tanlang:\n\nO‘tgan kunlarni tanlab bo‘lmaydi.',
        past: 'O‘tgan kunni tanlab bo‘lmaydi!',
        askTime: '⏰ Ko‘rik vaqtini tanlang:',
        booked: '✅ Ko‘rik muvaffaqiyatli belgilandi!',
        labels: ['👤 Ism', '📱 Telefon', '🏠 Xona', '📅 Sana', '⏰ Vaqt'],
        done: '🏗 Topshirilgan obyektlar:\n\n🚗 Samarqand Darvoza Moshina Bozori\n\n🎬 Videolar (Instagram Reels):',
        office: '🏢 Bizning ofis:',
        site: '🚧 Qurilish joyi:',
        contact: '📞 Operator bilan aloqa:',
        home: '🏠 Asosiy menyudasiz!',
        months: ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'],
        days: ['Du', 'Se', 'Cho', 'Pa', 'Ju', 'Sha', 'Ya']
    },
    ru: {
        menu: [
            ['📅 Записаться на просмотр', '🏗 Сданные объекты'],
            ['🏢 Локация офиса', '🚧 Локация стройки'],
            ['📞 Связь с оператором', 'ℹ️ Главная'],
            [LANG_BTN]
        ],
        welcome: 'Здравствуйте! 👋\n\nДобро пожаловать в бот Star House Residence!',
        askName: '👤 Напишите имя и фамилию:\nНапример: Али Валиев',
        badName: '❌ Напишите имя и фамилию полностью.\nНапример: Али Валиев',
        askPhone: '📱 Отправьте ваш номер телефона:',
        sendPhone: '📱 Отправить номер',
        badPhone: '❌ Неверный номер.\nНапример: +998901234567',
        ownPhone: '❌ Отправьте свой номер.',
        pressStart: 'Сначала нажмите /start.',
        saved: '✅ Ваши данные сохранены!',
        error: '❌ Ошибка при сохранении!',
        askRooms: '🏠 Сколько комнат вам нужно?',
        room: n => `${n}-комнатная`,
        askDate: '📅 Выберите дату просмотра:\n\nПрошедшие дни выбрать нельзя.',
        past: 'Прошедшую дату выбрать нельзя!',
        askTime: '⏰ Выберите время просмотра:',
        booked: '✅ Вы успешно записаны на просмотр!',
        labels: ['👤 Имя', '📱 Телефон', '🏠 Квартира', '📅 Дата', '⏰ Время'],
        done: '🏗 Сданные объекты:\n\n🚗 Автомобильный рынок «Самарканд Дарвоза»\n\n🎬 Видео (Instagram Reels):',
        office: '🏢 Наш офис:',
        site: '🚧 Место стройки:',
        contact: '📞 Связь с оператором:',
        home: '🏠 Вы в главном меню!',
        months: ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'],
        days: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
    }
};

const ALL_BUTTONS = [...T.uz.menu.flat(), ...T.ru.menu.flat()];
const both = (row, col) => [T.uz.menu[row][col], T.ru.menu[row][col]];
const t = ctx => T[getUser(ctx.from.id).lang] || T.uz;
const mainMenu = L => Markup.keyboard(L.menu).resize();
const phoneKeyboard = L => Markup.keyboard([
    [Markup.button.contactRequest(L.sendPhone)]
]).resize().oneTime();

const langKeyboard = Markup.inlineKeyboard([[
    Markup.button.callback('🇺🇿 O‘zbekcha', 'lang_uz'),
    Markup.button.callback('🇷🇺 Русский', 'lang_ru')
]]);

// ==================================
// KALENDAR
// ==================================

function formatDate(year, month, day) {
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function todayISO() {
    const now = new Date();
    return formatDate(now.getFullYear(), now.getMonth(), now.getDate());
}

function buildCalendar(L, year, month) {
    const start = (new Date(year, month, 1).getDay() + 6) % 7;
    const total = new Date(year, month + 1, 0).getDate();
    const prev = new Date(year, month - 1, 1);
    const next = new Date(year, month + 1, 1);
    const today = todayISO();
    const empty = () => Markup.button.callback(' ', 'cal_noop');

    const rows = [
        [
            Markup.button.callback('◀️', `cal_nav_${prev.getFullYear()}_${prev.getMonth()}`),
            Markup.button.callback(`${L.months[month]} ${year}`, 'cal_noop'),
            Markup.button.callback('▶️', `cal_nav_${next.getFullYear()}_${next.getMonth()}`)
        ],
        L.days.map(x => Markup.button.callback(x, 'cal_noop'))
    ];

    const cells = Array.from({ length: start }, empty);

    for (let day = 1; day <= total; day++) {
        const iso = formatDate(year, month, day);
        cells.push(iso < today
            ? Markup.button.callback('·', 'cal_past')
            : Markup.button.callback(String(day), `cal_day_${iso}`));
    }

    while (cells.length % 7) cells.push(empty());
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));

    return Markup.inlineKeyboard(rows);
}

async function showCalendar(ctx, year, month, edit = false) {
    const L = t(ctx);
    const keyboard = buildCalendar(L, year, month);

    if (edit) {
        try {
            return await ctx.editMessageText(L.askDate, keyboard);
        } catch (error) {
            console.log('Kalendar yangilash:', error.message);
        }
    }

    return ctx.reply(L.askDate, keyboard);
}

// ==================================
// START VA TIL
// ==================================

bot.start(async ctx => {
    ctx.session = { fromStart: true };

    const caption = 'Tilni tanlang / Выберите язык:';

    if (fs.existsSync(WELCOME_IMAGE)) {
        return ctx.replyWithPhoto(
            { source: fs.createReadStream(WELCOME_IMAGE) },
            { caption, ...langKeyboard }
        );
    }

    return ctx.reply(caption, langKeyboard);
});

bot.action(/lang_(uz|ru)/, async ctx => {
    await ctx.answerCbQuery();

    const lang = ctx.match[1];
    const L = T[lang];
    saveUser({ id: ctx.from.id, username: ctx.from.username || '', lang });

    if (ctx.session.fromStart) {
        ctx.session = { step: 'name' };
        return ctx.reply(`${L.welcome}\n\n${L.askName}`, Markup.removeKeyboard());
    }

    ctx.session.step = null;
    return ctx.reply(L.home, mainMenu(L));
});

// ==================================
// ISM VA TELEFON
// ==================================

bot.on('text', async (ctx, next) => {
    const text = ctx.message.text.trim();
    const L = t(ctx);

    // Menyu tugmasi ism yoki raqam deb olinmasin
    if (ALL_BUTTONS.includes(text)) {
        ctx.session.step = null;
        return next();
    }

    if (ctx.session.step === 'name') {
        const [ism, ...rest] = text.split(/\s+/);
        if (!rest.length) return ctx.reply(L.badName);

        const familiya = rest.join(' ');
        saveUser({ id: ctx.from.id, name: `${ism} ${familiya}`, ism, familiya });
        ctx.session.step = 'phone';

        return ctx.reply(L.askPhone, phoneKeyboard(L));
    }

    if (ctx.session.step === 'phone') {
        let digits = text.replace(/[\s()-]/g, '').replace(/^\+/, '');
        if (/^\d{9}$/.test(digits)) digits = '998' + digits;

        if (!/^998\d{9}$/.test(digits)) {
            return ctx.reply(L.badPhone, phoneKeyboard(L));
        }

        return savePhone(ctx, '+' + digits);
    }

    return next();
});

async function savePhone(ctx, phone) {
    const L = t(ctx);

    try {
        const user = saveUser({ id: ctx.from.id, phone });
        ctx.session.step = null;

        return ctx.reply(
            `${L.saved}\n\n${L.labels[0]}: ${user.name}\n${L.labels[1]}: ${user.phone}`,
            mainMenu(L)
        );
    } catch (error) {
        console.error('TELEFON SAQLASH XATOSI:', error);
        return ctx.reply(L.error);
    }
}

bot.on('contact', async ctx => {
    const L = t(ctx);
    const contact = ctx.message.contact;

    if (ctx.session.step !== 'phone') return ctx.reply(L.pressStart);

    if (contact.user_id && contact.user_id !== ctx.from.id) {
        return ctx.reply(L.ownPhone);
    }

    return savePhone(ctx, '+' + contact.phone_number.replace(/^\+/, ''));
});

// ==================================
// KO‘RIK BELGILASH
// ==================================

bot.hears(both(0, 0), async ctx => {
    const L = t(ctx);
    const user = getUser(ctx.from.id);

    if (!user.name) {
        ctx.session.step = 'name';
        return ctx.reply(L.askName);
    }

    if (!user.phone) {
        ctx.session.step = 'phone';
        return ctx.reply(L.askPhone, phoneKeyboard(L));
    }

    ctx.session.step = 'visit_rooms';

    return ctx.reply(L.askRooms, Markup.inlineKeyboard(
        [1, 2, 3].map(n => [Markup.button.callback(L.room(n), `rooms_${n}`)])
    ));
});

bot.action(/rooms_(1|2|3)/, async ctx => {
    await ctx.answerCbQuery();
    if (ctx.session.step !== 'visit_rooms') return;

    ctx.session.rooms = ctx.match[1] + ' xonali';
    saveUser({ id: ctx.from.id, rooms: ctx.session.rooms });
    ctx.session.step = 'visit_date';

    const now = new Date();
    return showCalendar(ctx, now.getFullYear(), now.getMonth());
});

bot.action('cal_noop', ctx => ctx.answerCbQuery());

bot.action('cal_past', ctx => ctx.answerCbQuery(t(ctx).past));

bot.action(/cal_nav_(\d+)_(\d+)/, async ctx => {
    await ctx.answerCbQuery();
    return showCalendar(ctx, Number(ctx.match[1]), Number(ctx.match[2]), true);
});

bot.action(/cal_day_(\d{4}-\d{2}-\d{2})/, async ctx => {
    const L = t(ctx);
    const date = ctx.match[1];

    if (date < todayISO()) return ctx.answerCbQuery(L.past);

    await ctx.answerCbQuery();
    if (ctx.session.step !== 'visit_date') return;

    ctx.session.visitDate = date;
    ctx.session.step = 'visit_time';

    const rows = [];

    for (let hour = 9; hour <= 18; hour++) {
        const h = String(hour).padStart(2, '0');
        rows.push([
            Markup.button.callback(`${h}:00`, `time_${h}:00`),
            Markup.button.callback(`${h}:30`, `time_${h}:30`)
        ]);
    }

    return ctx.reply(L.askTime, Markup.inlineKeyboard(rows));
});

bot.action(/time_(\d{2}:\d{2})/, async ctx => {
    await ctx.answerCbQuery();
    if (ctx.session.step !== 'visit_time') return;

    const L = t(ctx);

    try {
        const user = saveUser({
            id: ctx.from.id,
            rooms: ctx.session.rooms,
            visitDate: ctx.session.visitDate,
            visitTime: ctx.match[1]
        });

        ctx.session.step = null;
        sendToCRM(user);

        const values = [
            user.name, user.phone, L.room(parseInt(user.rooms, 10)),
            user.visitDate, user.visitTime
        ];

        return ctx.reply(
            `${L.booked}\n\n` + values.map((v, i) => `${L.labels[i]}: ${v}`).join('\n'),
            mainMenu(L)
        );
    } catch (error) {
        console.error('KO‘RIK XATOSI:', error);
        return ctx.reply(L.error);
    }
});

// ==================================
// MENYU BO‘LIMLARI
// ==================================

bot.hears(both(0, 1), ctx => ctx.reply(
    t(ctx).done,
    Markup.inlineKeyboard(COMPLETED_OBJECTS_VIDEOS.map((item, i) => [
        Markup.button.url(`${i + 1}-video (Instagram Reel)`, item.url)
    ]))
));

async function sendPlace(ctx, title, place) {
    await ctx.reply(title, mainMenu(t(ctx)));
    return ctx.replyWithLocation(place.latitude, place.longitude);
}

bot.hears(both(1, 0), ctx => sendPlace(ctx, t(ctx).office, OFFICE_LOCATION));
bot.hears(both(1, 1), ctx => sendPlace(ctx, t(ctx).site, CONSTRUCTION_LOCATION));

bot.hears(both(2, 0), ctx => ctx.reply(
    `${t(ctx).contact}\n\n+998884597777\n+998979560000`,
    mainMenu(t(ctx))
));

bot.hears(both(2, 1), ctx => ctx.reply(t(ctx).home, mainMenu(t(ctx))));

bot.hears(LANG_BTN, ctx => {
    ctx.session.fromStart = false;
    return ctx.reply('Tilni tanlang / Выберите язык:', langKeyboard);
});

// ==================================
// BOTNI ISHGA TUSHIRISH
// ==================================

if (!fs.existsSync(VIDEOS_DIR)) {
    fs.mkdirSync(VIDEOS_DIR, { recursive: true });
}

bot.catch(error => {
    console.error('❌ BOT XATOSI:', error);
});

ensureUsersFile();

console.log('📁 USERS.JSON:', USERS_FILE);

bot.launch(() => {
    console.log('✅ BOT ISHLADI!');
}).catch(error => {
    console.error('❌ BOT ISHLAMADI:', error);
    process.exit(1);
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));