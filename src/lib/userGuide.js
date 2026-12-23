/**
 * LifeTracker User Guide: the single source of truth.
 *
 * The /guide page renders these sections, and the AI Assistant answers
 * "how does X work" questions from the same text (see appKnowledge.js), so
 * the two can never drift apart. When a feature changes, update it here.
 *
 * `icon` is a lucide-react icon name, resolved by the guide page.
 * `keywords` help the Assistant find the right section for a question.
 */
export const GUIDE_SECTIONS = [
    {
        id: 'getting-started',
        title: 'Getting Started',
        category: 'Basics',
        icon: 'Compass',
        color: '#6366f1',
        summary: 'Your Home screen, the Vital Seven habits, moving around the app and installing it on your phone.',
        keywords: ['home', 'dashboard', 'start', 'new', 'sign up', 'navigation', 'install', 'pwa', 'iphone', 'android', 'dock', 'vital seven', 'vital', 'starter', 'default habits'],
        topics: [
            {
                title: 'The Home screen',
                content: "Home shows today's date, a Journal shortcut, Daily Status (habits completed and tasks remaining), a 7-day spending trend, and Quick Access cards for the AI Assistant, Todos, Split a Bill and the Daily Report.",
            },
            {
                title: 'The Vital Seven',
                content: "Every account comes with The Vital Seven, seven healthy daily habits: Wake up early, Drink a glass of water, Meditate 10 minutes, Walk 10,000 steps, Eat healthy, No screens before bed and Sleep on time. They sit in their own section at the top of the Habits page, with a ring showing how many you've done today. Tap the section header to fold it away. They can't be deleted, but you can pause any of them. Your Vital Seven progress is the only habit data your friends can see.",
            },
            {
                title: 'Moving around',
                content: 'On phones, the bottom bar has Home, Habits, Calories, Finances and Friends. Tap a tab, or drag the highlighted bubble across the bar. On larger screens the same pages are in the left sidebar. Your profile picture (top right) opens the profile menu.',
            },
            {
                title: 'Install on your phone',
                content: "iPhone: open LifeTracker in Safari, tap Share (the square with an up arrow) and choose 'Add to Home Screen'. Android: open it in Chrome, tap the ⋮ menu and choose 'Install app' or 'Add to Home screen'. It then opens full screen like a normal app.",
            },
        ],
    },
    {
        id: 'habits',
        title: 'Habits & Streaks',
        category: 'Growth',
        icon: 'Activity',
        color: '#10b981',
        summary: 'Create habits, check them off, keep streaks going, pause for holidays, and see your progress.',
        keywords: ['habit', 'habits', 'icon', 'emoji', 'streak', 'check', 'complete', 'missed', 'failed', 'pause', 'vacation', 'holiday', 'reorder', 'analytics', 'morning', 'evening', 'schedule', 'days', 'tracking start', 'accountability', 'partner'],
        topics: [
            {
                title: 'Adding a habit',
                content: "Tap + on the Habits page. Enter a name; an icon (emoji) is suggested from the name, and you can tap another one. Choose Morning or Evening and the days of the week it applies to (every day by default), optionally invite a friend as an accountability partner, and tap 'Start Habit'. If no icon fits the name, the AI picks one for you. Change a habit's icon later from its details. Your own habits are listed under 'Your habits' and are private to you.",
            },
            {
                title: 'Checking off a habit',
                content: 'Each habit card has a switch. Tap it to mark the habit done; tap again to undo. Drag the switch to the left to mark it missed. Tap a day in the week strip to view or fix an earlier day.',
            },
            {
                title: 'How streaks work',
                content: "A streak counts the scheduled days in a row you completed a habit. Days the habit isn't scheduled (for example weekends for a weekday habit) are skipped and don't break it. Paused days also keep the streak. Today doesn't count against you until it's over. A missed day ends the streak.",
            },
            {
                title: 'Pausing and vacation mode',
                content: "Tap the pause button at the top of the Habits page. Pause a single habit, or use Pause All from a start date for a holiday. Paused days don't break streaks. Resume from the same place when you're back.",
            },
            {
                title: 'Tracking start date',
                content: "Use 'Set a global tracking start date' on the Habits page to ignore everything before a date, which is useful when you restart. Streaks and success rates are calculated from that date.",
            },
            {
                title: 'Habit details',
                content: 'Tap a habit name to open its details: current streak, best streak, success rate and total check-ins, a month calendar you can mark, its time of day and icon, pausing, inviting an accountability partner, and deleting it (not available for the Vital Seven).',
            },
            {
                title: 'Analytics and reordering',
                content: "The chart button opens Analytics: weekly or monthly completion, with All, Morning or Evening habits, per-day rates and a per-habit breakdown. Use 'Reorder' above the list to drag habits into the order you want.",
            },
        ],
    },
    {
        id: 'calories',
        title: 'Calories, Water & Weight',
        category: 'Health',
        icon: 'Flame',
        color: '#f97316',
        summary: 'Pick a cut, maintain or bulk, see how many calories you have left today, log a whole meal in a few taps, and track water, exercise and weight.',
        keywords: ['inbody', 'body scan', 'muscle', 'body fat', 'advice', 'get advice', 'evening update', 'your day', 'calorie', 'calories', 'food', 'meal', 'breakfast', 'lunch', 'dinner', 'snack', 'pre-workout', 'post-workout', 'workout', 'incline', 'treadmill', 'plate', 'macro', 'protein', 'carbs', 'fat', 'fiber', 'fibre', 'sugar', 'water', 'exercise', 'weight', 'bmr', 'burned', 'chart', 'goal', 'plan', 'cut', 'cutting', 'bulk', 'bulking', 'maintain', 'lose weight', 'gain weight', 'target', 'aim', 'on track', 'short', 'workouts', 'limit', 'left', 'over', 'deficit', 'surplus', 'scan', 'label', 'saved foods', 'my foods', 'usual', 'yesterday', 'nutrition', 'delete', 'remove', 'edit', 'undo', 'portion', 'log', 'trends', 'analytics', 'average', 'chart'],
        topics: [
            {
                title: 'The main screen',
                content: "The big number is how many calories you have left today: your daily goal plus what you burned exercising, minus what you've eaten. Below it are protein, carbs and fat, then your meals, water, exercise and weight, and 'Get advice' at the bottom. Tap anything to see its details: the big number shows how it adds up, and the nutrients show which foods they came from. Once you've picked a goal, the bar under the number is split by meal and fills up as you eat, and a line below it says what's next.",
            },
            {
                title: 'Your plan: cut, maintain or bulk',
                content: "Tap 'Set a goal' (later 'Your plan') under the big number, or the sliders button and then 'Your plan'. Pick Cut to lose about 0.3 kg a week, Maintain to stay the same, or Bulk to gain about 0.3 kg a week. The calories come from your BMR (what your body burns at rest: the number you typed in, or else your latest InBody scan, or else the Mifflin-St Jeor formula) and everyday movement, estimated at 20% of BMR: Cut is your BMR, Maintain is BMR plus movement, and Bulk is that plus 300. Exercise is always added on top. The same sheet has your weight, target weight, height, age, sex, protein goal (1.6 g per kg), water goal (from your weight) and workouts a week. You can type your own BMR, calories, protein or water; clear the number to go back to the one worked out for you. Changing your plan only affects today onwards, so earlier days keep the plan you had then.",
            },
            {
                title: 'Meal targets and staying on track',
                content: "With a goal, each meal still to come shows 'Aim for about 250' and each logged meal shows its target, with a tick when it helps your goal. Targets start at 25% breakfast, 35% lunch, 10% snack and 30% dinner. After 7 days with at least two meals logged they follow how you usually eat, and they adjust through the day to what you've already had. Pre-workout and Post-workout count towards the day but have no target. On a cut only eating too much counts as off track, on a bulk only eating too little, and on Maintain either. The page only says you're short or over from 7 pm, when the day is nearly done.",
            },
            {
                title: 'Logging a meal',
                content: "Tap + next to a meal. The foods you usually have at that meal are listed first with the amount you had last time, so tap each one you ate. 'Same as yesterday' picks the whole meal you had last time. Use − and + to change an amount, or tap a picked food to type an exact amount in pieces, cups, grams or ml. When everything is picked, tap 'Add 3 foods' (the number matches what you picked). The bar at the bottom shows the total and what you'll have left. To log to a different meal, tap the meal's name at the top; Pre-workout and Post-workout are there too.",
            },
            {
                title: 'Typing a meal',
                content: "Type a food in the search box to find it, with an amount if you like: '2 roti', '150 g rice', '200 ml milk'. You can also type the whole meal, such as '2 roti, dal and a bowl of curd'; each food is found separately and one button picks them all.",
            },
            {
                title: "When a food isn't found",
                content: "Under the search box, 'Look up online' finds the nutrition values, 'Scan a label' reads them from a photo of the nutrition table, and 'Enter it myself' lets you type them. The food is saved, so you can find it next time.",
            },
            {
                title: 'Changing or removing a logged food',
                content: "Tap a meal to see what's in it, then tap a food to change its amount, move it to another meal or remove it. After removing something, an Undo message stays for a few seconds; tap it to bring the entry back.",
            },
            {
                title: 'Water, exercise and weight',
                content: "Water: tap '+ 250 ml' on the main screen, or tap Water for other amounts, today's drinks, the past week and your daily goal. Exercise: tap + to add one, pick Walking, Incline walk, Running, Gym or Other, and set the minutes. Calories are estimated from your weight (a 30-minute incline walk at 70 kg is about 210) and you can type over them; for Other, 'Estimate' works them out. Tap Exercise to see which days you trained this week; with a goal it counts towards your workouts a week. Weight: tap + to record a weigh-in and see your last 3 months. It compares this week's average with last week's, because water and food move your weight from day to day. In the evening these sheets also say whether you're on track for your goal.",
            },
            {
                title: 'InBody scans',
                content: "Open 'Your plan' or tap Weight, then tap 'InBody scan'. Tap 'Add photo' to take a photo of your result sheet or pick one from your gallery. The app reads the weight, muscle, body fat, BMR, visceral fat and body water, and you check them before saving; a number that doesn't fit the others is marked. Tap the photo to read it up close. You can also type the numbers in. The photo is sent to Groq to be read and isn't kept: only the numbers are saved. Your plan then uses the scan's BMR, and the scan's weight is added to your weight log for that day. With two or more scans you see what changed in muscle and fat. Scans can be edited or removed. The Assistant knows your latest scan and the one before it.",
            },
            {
                title: 'Get advice and the evening update',
                content: "Tap 'Get advice' at the bottom of Calories. During the day it opens 'Right now': where you stand and what to have next, with no verdict on the day. From 7 pm to midnight it's 'Your day': how the day went, your calories, protein, water and exercise against your goals, and one thing to do tomorrow. That update is written when you open Calories after 7 pm, so it's ready before you tap. It's checked every hour while Calories is open, and rewritten only if you logged something new. 'Get advice on your weight' is in the Weight sheet and on your InBody scan. 'Continue chat' takes the advice to the Assistant, where you can ask more. The numbers are worked out by the app and the AI only puts them into words, so today's food, weight and scan numbers are sent to Groq for it, including for the evening update. Without a connection the app writes the advice itself. It's general guidance, not medical advice.",
            },
            {
                title: 'Settings',
                content: "The sliders button at the top has 'Your plan' (goal, body details, protein, water and InBody scans) and 'My foods'. Until you pick a goal, the big number counts down from your resting burn (BMR), or from the daily goal you set earlier.",
            },
            {
                title: 'My foods',
                content: "In settings (the sliders button), 'My foods' lists every food you've saved. Tap one to correct its values or serving size, or tap 'New food' to add one.",
            },
            {
                title: 'Trends: when it opens',
                content: "The chart button appears at the top of Calories once you've logged food on 7 days, not counting today. The days don't have to be in a row. Week opens after 7 days, Month after 14 and 3 months after 30. Trends only covers finished days, so today shows up tomorrow.",
            },
            {
                title: 'Trends: Energy, Food and Body',
                content: "Energy compares what you ate with what you burned. The orange line is what you ate, the other line is what you burned, and the space between them is filled in: orange for a surplus, the theme colour for a deficit. The dashed line is your BMR and the small line underneath is exercise. Burned is BMR plus daily movement (estimated at 20% of BMR) plus exercise. The list below adds it all up; tap BMR or Exercise to read more. Food has Meals (how much you eat at each meal), Foods (what most of your calories come from) and Nutrients (protein, carbs, fat, fibre and sugar). Body has Weight, Water and Exercise. Each opens its own page.",
            },
            {
                title: 'Trends: reading the lines',
                content: "Slide a finger along a line to see one day. On Energy every number on the page follows your finger; 'Show average' goes back, and 'Open this day' takes you to that day's meals. Month shows 3-day averages and 3 months shows weekly averages, so one odd day doesn't hide the direction. Days without food logged are left out of food averages, and the list then says how many days it counted.",
            },
            {
                title: 'Past days',
                content: "Tap ‹ next to the day to go back one day, or tap the day's name to pick a date. Anything you add goes to the day you're looking at. 'Back to today' returns you to today.",
            },
        ],
    },
    {
        id: 'finances',
        title: 'Finances',
        category: 'Money',
        icon: 'Wallet',
        color: '#a855f7',
        summary: 'Log expenses, see how your month is going, set budgets, track subscriptions and keep a shopping list.',
        keywords: ['money', 'finance', 'finances', 'expense', 'spend', 'spending', 'income', 'budget', 'category', 'subcategory', 'recurring', 'subscription', 'shopping', 'burn rate', 'runway', 'safe to spend', 'outlier', 'privacy', 'hide', 'split with people'],
        topics: [
            {
                title: 'Logging an expense',
                content: "Tap + on the Finances page. Enter the amount and what it was for, pick a category (and optionally a subcategory), and choose the date. 'Split with people' records that you shared the cost. Tap an expense in the list to edit or delete it.",
            },
            {
                title: 'Overview card',
                content: "The Overview tab shows this month's spend, your daily burn rate (average spend per day), whether you're on track for the month, how much is safe to spend today, and fixed vs daily spending. The 'Ignoring >₹5k outliers' setting leaves big one-off purchases out of the forecast. Tap the eye icon to hide amounts when others can see your screen.",
            },
            {
                title: 'Categories and subcategories',
                content: "The Categories tab lists your spending categories with this month's spend against each budget. Tap one to add subcategories, see its analytics and history, or change its settings. Use 'Add Category' for a new one with a colour, icon and optional monthly budget.",
            },
            {
                title: 'Budgets and subscriptions',
                content: "The Budgets tab shows your total monthly budgets and fixed commitments (recurring payments like rent or Netflix), with the projected yearly cost. Create budgets linked to one or more categories with 'New Budget'.",
            },
            {
                title: 'Analytics',
                content: "The Analytics tab shows total and daily-average spend, top category, peak spend day, the spending trend, category distribution, weekday vs weekend rhythm and big purchases. Switch between Weekly and Monthly, and use 'Recurring: ON/OFF' to include or exclude fixed payments.",
            },
            {
                title: 'Shopping list',
                content: "The Shopping tab is a checklist of things to buy, each tagged with a category. Tap 'Got it' when you buy something to turn it into a logged expense.",
            },
        ],
    },
    {
        id: 'todos',
        title: 'Tasks',
        category: 'Productivity',
        icon: 'CheckSquare',
        color: '#38bdf8',
        summary: 'Add tasks with deadlines and difficulty, earn XP for finishing them, and keep overdue work visible.',
        keywords: ['task', 'tasks', 'todo', 'todos', 'deadline', 'due', 'overdue', 'difficulty', 'easy', 'medium', 'hard', 'xp', 'level', 'upcoming'],
        topics: [
            {
                title: 'Adding a task',
                content: "Type in 'Add a new task…' and tap Add. The sliders button sets a due date (Today, Tomorrow or a custom date) and difficulty: Easy (+10 XP), Medium (+25 XP) or Hard (+50 XP). The microphone lets you dictate a task.",
            },
            {
                title: 'Views and filters',
                content: 'Switch between Today, Upcoming, All and Done, and filter by difficulty. Overdue tasks are marked in red and counted at the top. Tick the box to complete a task; use the pencil to edit or the bin to delete.',
            },
            {
                title: 'Task levels',
                content: 'Completed tasks earn XP. Levels: Apprentice Focus (0 XP), Velocity Builder (100), Task Master (250), Productivity Champion (500) and Grandmaster of Flow (1,000). Tap the level pill at the top for your stats.',
            },
        ],
    },
    {
        id: 'journal',
        title: 'Journal',
        category: 'Mind',
        icon: 'BookOpen',
        color: '#ec4899',
        summary: 'A short daily reflection with a mood, kept private with end-to-end encryption.',
        keywords: ['journal', 'diary', 'mood', 'reflection', 'highlights', 'thoughts', 'tomorrow', 'encryption', 'e2ee', 'vault', 'pin', 'recovery key', 'private'],
        topics: [
            {
                title: 'Writing an entry',
                content: "Open Journal from Home. Pick a mood (Rough, Meh, Okay, Good or Amazing) and write under Highlights, Thoughts and Tomorrow. Entries save automatically; the microphone next to each box dictates text. Use the week strip to read earlier days.",
            },
            {
                title: 'Encryption and vault PIN',
                content: "Journal text is encrypted on your device before it's saved, so nobody else, including the server, can read it. Tap the shield icon (or Profile menu > Privacy & Encryption) to set a vault PIN so you can unlock your journal on other devices, and to export your recovery key. Keep the recovery key somewhere safe: without it or your PIN, encrypted entries can't be recovered.",
            },
        ],
    },
    {
        id: 'assistant',
        title: 'AI Assistant',
        category: 'Intelligence',
        icon: 'Sparkles',
        color: '#f59e0b',
        summary: 'Ask questions about your own data, get a copyable summary of your day, and ask how the app works.',
        keywords: ['assistant', 'ai', 'chat', 'ask', 'question', 'summary', 'summarize', 'day summary', '/day', 'voice', 'copy', 'insight'],
        topics: [
            {
                title: 'Asking about your data',
                content: "Ask in plain language, for example 'How much did I spend on food this month?', 'Which habits did I miss this week?' 'What tasks are overdue?' or 'Am I gaining muscle?'. It knows your meals, plan, weight and latest InBody scan. The Assistant reads your data to answer; it doesn't change or add anything. Tap 'sources analyzed' under an answer to see what it looked at. The microphone lets you speak your question.",
            },
            {
                title: 'Summarize my day',
                content: "Tap 'Summarize my day' (a starter card, or the chip above the input), or type /day. You get one block of text covering today's calories and meals, habits, completed tasks, spending and journal entry, with a Copy button so you can paste it into another chatbot. It's built on your phone and nothing is sent to the AI.",
            },
            {
                title: 'Continue chat from Calories',
                content: "After 'Get advice' on the Calories page, 'Continue chat' opens the Assistant with that advice already in the chat, and suggests questions to ask next.",
            },
            {
                title: 'Questions about the app',
                content: "Ask things like 'How do streaks work?' or 'How do I log a meal?'. The Assistant answers from this User Guide.",
            },
        ],
    },
    {
        id: 'friends',
        title: 'Friends & Accountability',
        category: 'Community',
        icon: 'Users',
        color: '#ec4899',
        summary: 'Add friends by invite link, share habits as duo pacts, nudge each other and compare progress.',
        keywords: ['friend', 'friends', 'invite', 'username', 'link', 'request', 'duo', 'pact', 'nudge', 'leaderboard', 'ranks', 'compare', 'score', 'social'],
        topics: [
            {
                title: 'Your username and invite link',
                content: "Friends are added by invite only. Set your @username under Profile menu > Account Details, then use 'Invite Friends' or the share button on the Friends page to send your personal link. When someone opens it, they can send you a friend request.",
            },
            {
                title: 'Friend requests',
                content: "Incoming requests appear on the Friends tab, where you can accept or decline. Use ↻ to refresh. To remove a friend, open them and choose Remove.",
            },
            {
                title: 'Duo pacts and nudges',
                content: "A duo pact is a habit you and a friend both do. Create one by inviting a partner when adding a habit, or from a habit's details. Both of you see each other's status for today on the habit card, and you can send a nudge or a high-five. Manage pacts on the Duo tab.",
            },
            {
                title: 'Ranks and Compare',
                content: "Ranks is a leaderboard of you and your friends by habit score. Compare puts you head to head with one friend on consistency, streaks, check-ins, active habits and perfect days.",
            },
        ],
    },
    {
        id: 'habit-xp',
        title: 'Habit Score, XP & Levels',
        category: 'Growth',
        icon: 'Zap',
        color: '#eab308',
        summary: 'How your habit XP, level and rank title are calculated.',
        keywords: ['xp', 'level', 'score', 'rank', 'title', 'formula', 'points', 'perfect day', 'novice', 'master'],
        topics: [
            {
                title: 'Level formula',
                content: 'Level = floor(√(XP ÷ 35)) + 1. For example, 140 XP is level 3 and 315 XP is level 4.',
            },
            {
                title: 'Where XP comes from',
                content: 'Check-ins (+10 XP each, plus a smaller all-time weight), streak bonuses for keeping 3+ and 7+ day streaks, a consistency bonus (your completion rate × 1.5), +10 XP per active habit, and +20 XP for each perfect day where every scheduled habit was completed.',
            },
            {
                title: 'Rank titles',
                content: 'Level 1+: 🌱 Habit Novice · 4+: ⚡ Daily Apprentice · 8+: 🛡️ Discipline Knight · 13+: ⚔️ Consistency Champion · 20+: 🔮 Habit Master · 30+: 👑 Streak Warlord · 45+: 🌟 Mythic Titan.',
            },
        ],
    },
    {
        id: 'tools',
        title: 'Bill Splitter & Daily Report',
        category: 'Tools',
        icon: 'Split',
        color: '#06b6d4',
        summary: 'Split a bill with friends, and share a picture card of your day.',
        keywords: ['split', 'bill', 'receipt', 'gst', 'tax', 'tip', 'share', 'daily report', 'report card', 'feedback'],
        topics: [
            {
                title: 'Splitting a bill',
                content: "Open Split a Bill from Home. Take or upload a photo of the receipt and the items are read automatically, or tap 'Start Manual Split'. Add the people, assign each item (to one person or All), and add extra charges like GST or service charge, which are split in proportion to what each person ordered.",
            },
            {
                title: 'Daily Report card',
                content: "Tap Daily Report on Home to make a shareable image of your day. Choose a template (Minimal, Habits, Spending or Detailed) and a day; sensitive details like amounts are masked by default.",
            },
            {
                title: 'Sending feedback',
                content: 'Profile menu > Feedback lets you report a bug, request a feature or send general feedback, by typing or dictating. Your previous feedback is listed there too.',
            },
        ],
    },
    {
        id: 'settings',
        title: 'Themes, Account & Privacy',
        category: 'Settings',
        icon: 'Settings2',
        color: '#64748b',
        summary: 'Change the look of the app, manage your account, privacy and updates.',
        keywords: ['theme', 'themes', 'dark', 'light', 'zen', 'ocean', 'appearance', 'account', 'name', 'username', 'privacy', 'update', 'refresh', 'cache', 'offline', 'sign out', 'logout'],
        topics: [
            {
                title: 'Themes',
                content: "Profile menu > Appearance. Choose Light, Dark (default), Midnight Ocean or Ancient Zen. Ancient Zen is a calm light theme with its own paper texture, fonts and loading animation.",
            },
            {
                title: 'Account details',
                content: 'Profile menu > Account Details shows your name, @username and email. Edit your name or claim a username there.',
            },
            {
                title: 'Updates and offline use',
                content: "Your data is cached on the device so the app opens instantly, even with a weak connection. When a new version is available you're prompted to update; you can also tap Profile menu > Check for Updates.",
            },
            {
                title: 'Signing out',
                content: 'Profile menu > Sign Out.',
            },
        ],
    },
];

export const GUIDE_CATEGORIES = ['All', ...Array.from(new Set(GUIDE_SECTIONS.map((s) => s.category)))];

const sectionToMarkdown = (s) => [
    `## ${s.title}`,
    s.summary,
    ...s.topics.map((t) => `### ${t.title}\n${t.content}`),
].join('\n\n');

/** The whole guide as Markdown. */
export const guideToMarkdown = (sections = GUIDE_SECTIONS) => sections.map(sectionToMarkdown).join('\n\n---\n\n');

const STOP_WORDS = new Set(['how', 'what', 'where', 'when', 'why', 'who', 'does', 'did', 'can', 'the', 'and', 'for', 'with', 'into', 'from', 'that', 'this', 'there', 'work', 'works', 'use', 'using', 'app', 'lifetracker', 'you', 'your', 'are', 'get', 'set', 'add', 'make', 'want', 'need', 'about', 'show', 'tell']);

const ALL_TOPICS = GUIDE_SECTIONS.flatMap((s) => s.topics.map((t) => ({ s, title: t.title.toLowerCase(), text: `${t.title} ${t.content}`.toLowerCase(), t })));

/**
 * The guide topics that best answer a question, as Markdown, best first.
 * The Assistant can only take in a few thousand characters, so whole topics are
 * added while they fit (about `room` characters) rather than cutting one short.
 */
export const guideForTopic = (topic, room = 2500) => {
    const asked = String(topic || '').toLowerCase();
    const words = [...new Set(asked.split(/[^a-z0-9/]+/).filter((w) => w.length > 1 && !STOP_WORDS.has(w)).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w)))];
    const index = GUIDE_SECTIONS.map((s) => `- ${s.title}: ${s.summary}`).join('\n');

    // How well each section fits, from its keywords
    const fits = new Map(GUIDE_SECTIONS.map((s) => [s, (s.keywords || []).filter((k) => asked.includes(k)).length]));
    const bestFit = Math.max(...fits.values());
    // A word found in few topics says more about the question than a common one
    const has = (text, w) => (w.length > 3 ? text.includes(w) : new RegExp(`\\b${w}`).test(text));
    const weight = new Map(words.map((w) => [w, Math.log(1 + ALL_TOPICS.length / (1 + ALL_TOPICS.filter((x) => has(x.text, w)).length))]));
    const ranked = ALL_TOPICS.map((x) => {
        const hits = words.reduce((sum, w) => sum + (has(x.title, w) ? 3 : has(x.text, w) ? 1 : 0) * weight.get(w), 0);
        return { ...x, score: hits * (bestFit ? 0.5 + fits.get(x.s) / bestFit : 1) };
    }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
    if (!ranked.length) return `# LifeTracker User Guide (overview)\n\n${index}`;

    let used = 0;
    const picked = ranked.filter((x) => x.score >= ranked[0].score * 0.25)
        .map((x) => `## ${x.s.title}: ${x.t.title}\n${x.t.content}`)
        .filter((text, i) => {
            if (i && used + text.length > room) return false;
            used += text.length;
            return true;
        });
    return `# LifeTracker User Guide (the parts that fit the question)\n\n${picked.join('\n\n')}`;
};
