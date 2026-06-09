/**
 * =============================================
 * APP.JS - Core Application Logic v3.0
 * 
 * Handles:
 * - Data storage (localStorage)
 * - App state management
 * - Data migration for new fields
 * - Utility functions (dates, progress, etc.)
 * - JSON import/export
 * - PDF report generation
 * - Settings management
 * =============================================
 */

/* ─────────────────────────────────
   DATA STORAGE MODULE
   Wraps localStorage with error handling
   ───────────────────────────────── */
const Storage = {
    KEYS: {
        CATEGORIES: 'productivity_categories',
        TASKS: 'productivity_tasks',
        NOTES: 'productivity_notes',
        ROADMAP: 'productivity_roadmap',
        SETTINGS: 'productivity_settings',
        NOTIFICATIONS: 'productivity_notifications'
    },
    get(key) {
        try { const d = localStorage.getItem(key); return d ? JSON.parse(d) : null; }
        catch(e) { console.error('Storage read error:', e); return null; }
    },
    set(key, data) {
        try { localStorage.setItem(key, JSON.stringify(data)); }
        catch(e) { console.error('Storage write error:', e); }
    },
    remove(key) {
        try { localStorage.removeItem(key); }
        catch(e) { console.error('Storage remove error:', e); }
    },
    clearAll() { Object.values(this.KEYS).forEach(k => this.remove(k)); }
};

/* ─────────────────────────────────
   APP STATE
   Central in-memory data store
   ───────────────────────────────── */
const AppState = {
    categories: [],
    tasks: [],
    notes: [],
    roadmap: { finalGoal: 'Bioinformatics', checkpoints: [] },
    settings: {
        theme: 'light',
        finalGoal: 'Bioinformatics',
        defaultNotifyBefore: 3,
        autoArchiveDays: 7,
        notificationsEnabled: true,
        notificationsPermission: null
    },
    notifications: [],
    currentCategory: null,
    pendingImportData: null
};

/* ─────────────────────────────────
   DEFAULT DATA
   Used on first launch only
   ───────────────────────────────── */
const DefaultData = {
    categories: [
        { id: 'cat_1', name: 'Learning', icon: '📚', color: '#4F46E5', order: 0, type: 'kanban' },
        { id: 'cat_2', name: 'Projects', icon: '🚀', color: '#10B981', order: 1, type: 'kanban' },
        { id: 'cat_3', name: 'College Work', icon: '🎓', color: '#F59E0B', order: 2, type: 'kanban' },
        { id: 'cat_4', name: 'Entertainment', icon: '🎮', color: '#EC4899', order: 3, type: 'kanban' },
        { id: 'cat_5', name: 'Quick Notes', icon: '📝', color: '#06B6D4', order: 4, type: 'notes' }
    ],
    tasks: [
        {
            id: 'task_1', categoryId: 'cat_1',
            title: 'OS Tutorial', description: 'Complete operating systems tutorial series',
            status: 'inProgress', estimatedTime: '10 hours',
            dueDate: null, notifyBefore: 3, notified: false,
            completedAt: null, archivedAt: null,
            linkedTaskIds: ['task_2'], links: [],
            subtasks: [
                { id: 'sub_1', title: 'Watch lecture 1', completed: true, note: '', timestamp: '' },
                { id: 'sub_2', title: 'Watch lecture 2', completed: true, note: '', timestamp: '' },
                { id: 'sub_3', title: 'Implement example', completed: false, note: '', timestamp: '' },
                { id: 'sub_4', title: 'Revise notes', completed: false, note: '', timestamp: '' }
            ],
            createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
        },
        {
            id: 'task_2', categoryId: 'cat_2',
            title: 'Build OS Scheduler Simulation',
            description: 'Apply OS concepts to build a scheduler simulation',
            status: 'todo', estimatedTime: '15 hours',
            dueDate: null, notifyBefore: 3, notified: false,
            completedAt: null, archivedAt: null,
            linkedTaskIds: ['task_1'], links: [],
            subtasks: [
                { id: 'sub_5', title: 'Design architecture', completed: false, note: '', timestamp: '' },
                { id: 'sub_6', title: 'Implement FCFS', completed: false, note: '', timestamp: '' },
                { id: 'sub_7', title: 'Implement Round Robin', completed: false, note: '', timestamp: '' },
                { id: 'sub_8', title: 'Build visualization', completed: false, note: '', timestamp: '' }
            ],
            createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
        }
    ],
    notes: [
        { id: 'note_1', categoryId: 'cat_5', title: 'Buy groceries', content: 'Milk, eggs, bread', completed: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
    ],
    roadmap: {
        finalGoal: 'Bioinformatics',
        checkpoints: [
            { id: 'cp_1', title: 'Programming Basics', description: 'Master fundamentals', notes: '', linkedTasks: [], order: 0, completed: true },
            { id: 'cp_2', title: 'Python Mastery', description: 'Advanced Python', notes: '', linkedTasks: [], order: 1, completed: true },
            { id: 'cp_3', title: 'Algorithms', description: 'Algorithms & complexity', notes: '', linkedTasks: [], order: 2, completed: false },
            { id: 'cp_4', title: 'Machine Learning', description: 'ML fundamentals', notes: '', linkedTasks: [], order: 3, completed: false },
            { id: 'cp_5', title: 'Genomics', description: 'Genetics & genomics', notes: '', linkedTasks: [], order: 4, completed: false },
            { id: 'cp_6', title: 'Bioinformatics Tools', description: 'BLAST, alignment', notes: '', linkedTasks: [], order: 5, completed: false }
        ]
    }
};

/* ─────────────────────────────────
   UTILITY FUNCTIONS
   Shared helpers used across modules
   ───────────────────────────────── */
const Utils = {
    /** Generate unique ID with prefix */
    generateId(prefix = 'id') {
        return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    },

    /** Format date as short string: Mon, Dec 25 */
    formatDate(date) {
        const d = new Date(date);
        return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    },

    /** Format date with time in 12hr: Dec 25, 2024, 02:30 PM */
    formatDateTime(date) {
        const d = new Date(date);
        return d.toLocaleDateString('en-US', {
            month: 'short', day: 'numeric', year: 'numeric',
            hour: 'numeric', minute: '2-digit', hour12: true
        });
    },

    /** Format date for PDF: December 25, 2024 */
    formatDateLong(date) {
        const d = new Date(date);
        return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    },

    /** Format time only in 12hr: 02:30 PM */
    formatTime12(date) {
        const d = new Date(date);
        return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    },

    /** Calculate progress percentage safely */
    calculateProgress(completed, total) {
        if (total === 0) return 0;
        return Math.round((completed / total) * 100);
    },

    /** Show toast notification */
    showToast(message, duration = 3000) {
        const toast = document.getElementById('toast');
        const msg = document.getElementById('toastMessage');
        msg.textContent = message;
        toast.classList.add('active');
        setTimeout(() => toast.classList.remove('active'), duration);
    },

    /** Get readable status label */
    getStatusLabel(status) {
        return { 'todo': 'To Do', 'inProgress': 'In Progress', 'completed': 'Completed' }[status] || status;
    },

    /**
     * Determine urgency level based on due date
     * Returns: 'overdue', 'critical', 'warning', 'upcoming', 'normal', or 'none'
     */
    getUrgency(dueDate) {
        if (!dueDate) return 'none';
        const now = new Date();
        const due = new Date(dueDate);
        const hoursLeft = (due - now) / (1000 * 60 * 60);

        if (hoursLeft < 0) return 'overdue';
        if (hoursLeft < 6) return 'critical';
        if (hoursLeft < 24) return 'warning';
        if (hoursLeft < 72) return 'upcoming';
        return 'normal';
    },

    /** Get urgency display text */
    getUrgencyText(dueDate) {
        if (!dueDate) return '';
        const now = new Date();
        const due = new Date(dueDate);
        const hoursLeft = (due - now) / (1000 * 60 * 60);

        if (hoursLeft < 0) {
            const hoursOverdue = Math.abs(Math.floor(hoursLeft));
            if (hoursOverdue < 24) return `Overdue by ${hoursOverdue}h`;
            return `Overdue by ${Math.floor(hoursOverdue / 24)}d`;
        }
        if (hoursLeft < 1) return `Due in ${Math.floor(hoursLeft * 60)}min`;
        if (hoursLeft < 24) return `Due in ${Math.floor(hoursLeft)}h`;
        if (hoursLeft < 48) return 'Due tomorrow';
        return `Due in ${Math.floor(hoursLeft / 24)}d`;
    },

    /** Get urgency icon */
    getUrgencyIcon(urgency) {
        return { 'overdue': '🔴', 'critical': '🟠', 'warning': '🟡', 'upcoming': '🔵', 'normal': '🟢', 'none': '' }[urgency] || '';
    },

    /**
     * Calculate task progress including linked tasks
     * Uses visited set to prevent infinite loops in circular links
     */
    calculateTaskProgressWithLinks(task, visited = new Set()) {
        if (visited.has(task.id)) return { completed: 0, total: 0 };
        visited.add(task.id);

        let completed = 0, total = 0;

        // Count own subtasks
        if (task.subtasks && task.subtasks.length > 0) {
            total += task.subtasks.length;
            completed += task.subtasks.filter(s => s.completed).length;
        }

        // Count linked task subtasks recursively
        if (task.linkedTaskIds && task.linkedTaskIds.length > 0) {
            task.linkedTaskIds.forEach(linkedId => {
                const linked = AppState.tasks.find(t => t.id === linkedId);
                if (linked && !visited.has(linkedId)) {
                    const p = this.calculateTaskProgressWithLinks(linked, visited);
                    completed += p.completed;
                    total += p.total;
                }
            });
        }
        return { completed, total };
    },

    /**
     * Auto-detect link type from URL
     * Returns emoji icon based on domain
     */
    detectLinkType(url) {
        try {
            const hostname = new URL(url).hostname.toLowerCase();
            if (hostname.includes('youtube') || hostname.includes('youtu.be')) return { type: 'video', icon: '📺' };
            if (hostname.includes('github')) return { type: 'github', icon: '💻' };
            if (hostname.includes('drive.google')) return { type: 'drive', icon: '📁' };
            if (hostname.includes('docs.google')) return { type: 'docs', icon: '📄' };
            if (hostname.includes('sheets.google')) return { type: 'sheets', icon: '📊' };
            if (hostname.includes('figma')) return { type: 'figma', icon: '🎨' };
            if (hostname.includes('notion')) return { type: 'notion', icon: '📓' };
            if (hostname.includes('stackoverflow')) return { type: 'stackoverflow', icon: '🔍' };
            if (hostname.includes('medium')) return { type: 'article', icon: '📰' };
            if (hostname.includes('coursera') || hostname.includes('udemy')) return { type: 'course', icon: '🎓' };
            if (hostname.includes('wikipedia')) return { type: 'wiki', icon: '📚' };
            if (hostname.includes('twitter') || hostname.includes('x.com')) return { type: 'twitter', icon: '🐦' };
            if (hostname.includes('linkedin')) return { type: 'linkedin', icon: '💼' };
            return { type: 'link', icon: '🔗' };
        } catch (e) {
            return { type: 'link', icon: '🔗' };
        }
    },

    /**
     * Combine date and time inputs into ISO string
     * Handles 12hr format conversion
     */
    combineDateTimeToISO(dateStr, timeStr) {
        if (!dateStr) return null;
        if (!timeStr) timeStr = '23:59';
        return new Date(`${dateStr}T${timeStr}`).toISOString();
    },

    /**
     * Parse ISO date string into date and time input values
     * Returns { date: 'YYYY-MM-DD', time: 'HH:MM' }
     */
    parseISOToInputs(isoStr) {
        if (!isoStr) return { date: '', time: '' };
        const d = new Date(isoStr);
        const date = d.toISOString().split('T')[0];
        const time = d.toTimeString().slice(0, 5);
        return { date, time };
    }
};

/* ─────────────────────────────────
   MAIN APP OBJECT
   Initialization, data loading, settings
   ───────────────────────────────── */
const App = {
    /** Initialize the entire application */
    init() {
        this.loadData();
        this.migrateData();
        this.setupEventListeners();
        this.updateCurrentDate();
        this.applyTheme();

        // Initialize all modules
        Notifications.init();
        Archive.init();
        Dashboard.init();
        Tasks.init();
        Roadmap.init();

        // Run auto-archive check on startup
        Archive.autoArchive();

        // Check for overdue/upcoming tasks on startup
        Notifications.checkAllTasks();

        // Start background notification timer (every 60 seconds)
        setInterval(() => Notifications.checkAllTasks(), 60000);

        console.log('Productivity App v3.0 initialized');
    },

    /**
     * DATA MIGRATION
     * Handles upgrading old data format to new format
     * Runs on every load to ensure compatibility
     */
    migrateData() {
        let needsSave = false;

        // Migrate categories: add 'type' field if missing
        AppState.categories.forEach(cat => {
            if (!cat.type) { cat.type = 'kanban'; needsSave = true; }
        });

        // Migrate tasks: convert old format to new format
        AppState.tasks.forEach(task => {
            // Convert single linkedTaskId to array linkedTaskIds
            if (task.linkedTaskId !== undefined && !task.linkedTaskIds) {
                task.linkedTaskIds = task.linkedTaskId ? [task.linkedTaskId] : [];
                delete task.linkedTaskId;
                needsSave = true;
            }
            if (!task.linkedTaskIds) { task.linkedTaskIds = []; needsSave = true; }

            // Add new fields with defaults if missing
            if (task.dueDate === undefined) { task.dueDate = null; needsSave = true; }
            if (task.notifyBefore === undefined) { task.notifyBefore = AppState.settings.defaultNotifyBefore; needsSave = true; }
            if (task.notified === undefined) { task.notified = false; needsSave = true; }
            if (task.completedAt === undefined) {
                task.completedAt = task.status === 'completed' ? task.updatedAt : null;
                needsSave = true;
            }
            if (task.archivedAt === undefined) { task.archivedAt = null; needsSave = true; }
            if (!task.links) { task.links = []; needsSave = true; }

            // Convert old estimatedTime field name if needed
            if (task.estimatedTime === undefined) { task.estimatedTime = ''; }
        });

        if (needsSave) this.saveAllData();
    },

    /** Load data from localStorage, falling back to defaults */
    loadData() {
        AppState.categories = Storage.get(Storage.KEYS.CATEGORIES) || [...DefaultData.categories];
        AppState.tasks = Storage.get(Storage.KEYS.TASKS) || [...DefaultData.tasks];
        AppState.notes = Storage.get(Storage.KEYS.NOTES) || [...DefaultData.notes];
        AppState.roadmap = Storage.get(Storage.KEYS.ROADMAP) || { ...DefaultData.roadmap };
        AppState.notifications = Storage.get(Storage.KEYS.NOTIFICATIONS) || [];

        const storedSettings = Storage.get(Storage.KEYS.SETTINGS);
        if (storedSettings) {
            AppState.settings = { ...AppState.settings, ...storedSettings };
        }

        this.saveAllData();
    },

    /** Persist all in-memory data to localStorage */
    saveAllData() {
        Storage.set(Storage.KEYS.CATEGORIES, AppState.categories);
        Storage.set(Storage.KEYS.TASKS, AppState.tasks);
        Storage.set(Storage.KEYS.NOTES, AppState.notes);
        Storage.set(Storage.KEYS.ROADMAP, AppState.roadmap);
        Storage.set(Storage.KEYS.SETTINGS, AppState.settings);
        Storage.set(Storage.KEYS.NOTIFICATIONS, AppState.notifications);
    },

    /** Setup global event listeners */
    setupEventListeners() {
        // Settings
        document.getElementById('settingsBtn').addEventListener('click', () => this.openSettingsModal());
        document.getElementById('closeSettingsModal').addEventListener('click', () => this.closeModal('settingsModal'));

        // Theme
        document.getElementById('settingsTheme').addEventListener('change', (e) => {
            AppState.settings.theme = e.target.value;
            this.applyTheme();
            this.saveAllData();
        });

        // Final goal
        document.getElementById('settingsFinalGoal').addEventListener('change', (e) => {
            AppState.settings.finalGoal = e.target.value;
            AppState.roadmap.finalGoal = e.target.value;
            this.saveAllData();
            Roadmap.updateRoadmapPreview();
        });

        // Notification settings
        document.getElementById('settingsNotifications').addEventListener('change', (e) => {
            AppState.settings.notificationsEnabled = e.target.value === 'true';
            this.saveAllData();
        });
        document.getElementById('settingsDefaultNotify').addEventListener('change', (e) => {
            AppState.settings.defaultNotifyBefore = parseFloat(e.target.value) || 3;
            this.saveAllData();
        });
        document.getElementById('requestNotifPermission').addEventListener('click', () => {
            Notifications.requestPermission();
        });

        // Archive days setting
        document.getElementById('settingsArchiveDays').addEventListener('change', (e) => {
            AppState.settings.autoArchiveDays = parseInt(e.target.value) || 7;
            this.saveAllData();
        });

        // Reset data
        document.getElementById('resetDataBtn').addEventListener('click', () => {
            if (confirm('Reset ALL data? This cannot be undone.')) {
                Storage.clearAll();
                location.reload();
            }
        });

        // Export/Import
        document.getElementById('exportJSONBtn').addEventListener('click', () => this.exportJSON());
        document.getElementById('exportPDFBtn').addEventListener('click', () => this.exportPDF());
        document.getElementById('importJSONBtn').addEventListener('click', () => {
            document.getElementById('importFileInput').click();
        });
        document.getElementById('importFileInput').addEventListener('change', (e) => this.handleImportFile(e));

        // Import confirmation
        document.getElementById('closeImportConfirmModal').addEventListener('click', () => {
            this.closeModal('importConfirmModal');
            AppState.pendingImportData = null;
        });
        document.getElementById('cancelImportBtn').addEventListener('click', () => {
            this.closeModal('importConfirmModal');
            AppState.pendingImportData = null;
        });
        document.getElementById('confirmImportBtn').addEventListener('click', () => this.confirmImport());

        // View archive from settings
        document.getElementById('viewArchiveFromSettings').addEventListener('click', () => {
            this.closeModal('settingsModal');
            Archive.openArchiveModal();
        });

        // Close modals on backdrop click
        document.querySelectorAll('.modal').forEach(modal => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    this.closeModal(modal.id);
                    if (modal.id === 'importConfirmModal') AppState.pendingImportData = null;
                }
            });
        });
    },

    /** Display current date in header */
    updateCurrentDate() {
        document.getElementById('currentDate').textContent = Utils.formatDate(new Date());
    },

    /** Apply selected theme */
    applyTheme() {
        const theme = AppState.settings.theme;
        if (theme === 'auto') {
            const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
            document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
        } else {
            document.documentElement.setAttribute('data-theme', theme);
        }
    },

    /** Open settings modal with current values */
    openSettingsModal() {
        document.getElementById('settingsFinalGoal').value = AppState.settings.finalGoal;
        document.getElementById('settingsTheme').value = AppState.settings.theme;
        document.getElementById('settingsNotifications').value = String(AppState.settings.notificationsEnabled);
        document.getElementById('settingsDefaultNotify').value = AppState.settings.defaultNotifyBefore;
        document.getElementById('settingsArchiveDays').value = AppState.settings.autoArchiveDays;
        this.openModal('settingsModal');
    },

    /** Open any modal by ID */
    openModal(id) {
        document.getElementById(id).classList.add('active');
        document.body.style.overflow = 'hidden';
    },

    /** Close any modal by ID */
    closeModal(id) {
        document.getElementById(id).classList.remove('active');
        document.body.style.overflow = '';
    },

    /**
     * UPDATE QUICK STATS
     * Calculates and displays header statistics
     */
    updateQuickStats() {
        const totalTasks = AppState.tasks.filter(t => !t.archivedAt).length + AppState.notes.length;
        const completedTasks = AppState.tasks.filter(t => t.status === 'completed' && !t.archivedAt).length;
        const completedNotes = AppState.notes.filter(n => n.completed).length;

        // Count overdue tasks
        const overdue = AppState.tasks.filter(t =>
            !t.archivedAt && t.dueDate && Utils.getUrgency(t.dueDate) === 'overdue' && t.status !== 'completed'
        ).length;

        // Calculate overall progress
        let totalSub = 0, completedSub = 0;
        AppState.tasks.filter(t => !t.archivedAt).forEach(task => {
            if (task.subtasks.length > 0) {
                totalSub += task.subtasks.length;
                completedSub += task.subtasks.filter(s => s.completed).length;
            } else {
                totalSub += 1;
                if (task.status === 'completed') completedSub += 1;
            }
        });
        totalSub += AppState.notes.length;
        completedSub += completedNotes;

        document.getElementById('totalTasks').textContent = totalTasks;
        document.getElementById('completedToday').textContent = completedTasks + completedNotes;
        document.getElementById('overdueTasks').textContent = overdue;
        document.getElementById('overallProgress').textContent = `${Utils.calculateProgress(completedSub, totalSub)}%`;
    },

    /* ═══════════════════════════════
       JSON EXPORT
       ═══════════════════════════════ */
    exportJSON() {
        const data = {
            categories: AppState.categories,
            tasks: AppState.tasks,
            notes: AppState.notes,
            roadmap: AppState.roadmap,
            settings: AppState.settings,
            notifications: AppState.notifications,
            exportedAt: new Date().toISOString(),
            appVersion: '3.0.0'
        };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `productivity_backup_${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        Utils.showToast('✅ JSON backup downloaded!');
    },

    /* ═══════════════════════════════
       JSON IMPORT
       ═══════════════════════════════ */
    handleImportFile(event) {
        const file = event.target.files[0];
        if (!file) return;
        if (!file.name.endsWith('.json')) {
            Utils.showToast('❌ Please select a JSON file');
            event.target.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = JSON.parse(e.target.result);
                if (!this.validateImportData(data)) {
                    Utils.showToast('❌ Invalid backup file');
                    return;
                }
                AppState.pendingImportData = data;
                this.showImportConfirmation(data);
            } catch (err) {
                console.error('Import error:', err);
                Utils.showToast('❌ Error reading file');
            }
        };
        reader.readAsText(file);
        event.target.value = '';
    },

    /** Validate imported data has required structure */
    validateImportData(data) {
        if (!data.categories || !Array.isArray(data.categories)) return false;
        if (!data.tasks || !Array.isArray(data.tasks)) return false;
        if (!data.roadmap || typeof data.roadmap !== 'object') return false;
        for (const c of data.categories) { if (!c.id || !c.name) return false; }
        for (const t of data.tasks) { if (!t.id || !t.categoryId || !t.title) return false; }
        return true;
    },

    /** Show import confirmation with data preview */
    showImportConfirmation(data) {
        const preview = document.getElementById('importPreview');
        const totalCats = data.categories.length;
        const totalTasks = data.tasks.length;
        const totalNotes = data.notes ? data.notes.length : 0;
        const totalCPs = data.roadmap.checkpoints ? data.roadmap.checkpoints.length : 0;
        const exportDate = data.exportedAt ? Utils.formatDateTime(data.exportedAt) : 'Unknown';

        preview.innerHTML = `
            <div class="import-preview-title">📦 Backup Contents</div>
            <div class="import-preview-stats">
                <div class="import-stat"><div class="import-stat-value">${totalCats}</div><div class="import-stat-label">Categories</div></div>
                <div class="import-stat"><div class="import-stat-value">${totalTasks}</div><div class="import-stat-label">Tasks</div></div>
                <div class="import-stat"><div class="import-stat-value">${totalNotes}</div><div class="import-stat-label">Notes</div></div>
                <div class="import-stat"><div class="import-stat-value">${totalCPs}</div><div class="import-stat-label">Checkpoints</div></div>
            </div>
            <div class="import-date">Exported: ${exportDate}</div>
        `;
        document.getElementById('importMerge').checked = false;
        this.openModal('importConfirmModal');
    },

    /** Execute the import after user confirmation */
    confirmImport() {
        const data = AppState.pendingImportData;
        if (!data) { Utils.showToast('❌ No import data'); return; }

        if (document.getElementById('importMerge').checked) {
            this.mergeImportData(data);
        } else {
            this.replaceImportData(data);
        }

        this.saveAllData();
        this.closeModal('importConfirmModal');
        this.closeModal('settingsModal');
        AppState.pendingImportData = null;

        // Re-run migration on imported data
        this.migrateData();

        // Refresh everything
        Dashboard.renderCards();
        Roadmap.updateRoadmapPreview();
        this.updateQuickStats();
        Notifications.checkAllTasks();

        Utils.showToast('✅ Data imported successfully!');
    },

    /** Replace all app data with imported data */
    replaceImportData(data) {
        AppState.categories = data.categories;
        AppState.tasks = data.tasks;
        AppState.notes = data.notes || [];
        AppState.roadmap = data.roadmap;
        AppState.notifications = data.notifications || [];
        if (data.settings) AppState.settings = { ...AppState.settings, ...data.settings };
    },

    /** Merge imported data with existing (skip duplicate IDs) */
    mergeImportData(data) {
        const existCatIds = new Set(AppState.categories.map(c => c.id));
        data.categories.forEach(c => { if (!existCatIds.has(c.id)) AppState.categories.push(c); });

        const existTaskIds = new Set(AppState.tasks.map(t => t.id));
        data.tasks.forEach(t => { if (!existTaskIds.has(t.id)) AppState.tasks.push(t); });

        if (data.notes) {
            const existNoteIds = new Set(AppState.notes.map(n => n.id));
            data.notes.forEach(n => { if (!existNoteIds.has(n.id)) AppState.notes.push(n); });
        }

        if (data.roadmap?.checkpoints) {
            const existCPIds = new Set(AppState.roadmap.checkpoints.map(cp => cp.id));
            data.roadmap.checkpoints.forEach(cp => {
                if (!existCPIds.has(cp.id)) AppState.roadmap.checkpoints.push(cp);
            });
        }
    },

    /* ═══════════════════════════════
       PDF EXPORT
       Generates a printable HTML report
       ═══════════════════════════════ */
    exportPDF() {
        const loadingDiv = document.createElement('div');
        loadingDiv.className = 'pdf-generating';
        loadingDiv.innerHTML = `<div class="pdf-generating-spinner"></div><div class="pdf-generating-text">Generating PDF...</div>`;
        document.body.appendChild(loadingDiv);

        setTimeout(() => {
            const content = this.generatePDFContent();
            const win = window.open('', '_blank');
            if (!win) {
                document.body.removeChild(loadingDiv);
                Utils.showToast('❌ Popup blocked! Allow popups and retry.');
                return;
            }
            win.document.write(content);
            win.document.close();
            win.onload = () => {
                document.body.removeChild(loadingDiv);
                setTimeout(() => win.print(), 500);
            };
        }, 100);
    },

    /** Generate complete HTML for PDF report */
    generatePDFContent() {
        const date = Utils.formatDateLong(new Date());
        const stats = this.calculateStatistics();
        const activeTasks = AppState.tasks.filter(t => !t.archivedAt);
        const archivedTasks = AppState.tasks.filter(t => t.archivedAt);

        // Count overdue
        const overdueTasks = activeTasks.filter(t =>
            t.dueDate && Utils.getUrgency(t.dueDate) === 'overdue' && t.status !== 'completed'
        );

        return `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>Productivity Report - ${date}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1E293B;line-height:1.6;padding:40px;max-width:800px;margin:0 auto}
@media print{body{padding:20px}.page-break{page-break-before:always}.no-print{display:none}}
.header{text-align:center;margin-bottom:40px;padding-bottom:20px;border-bottom:3px solid #4F46E5}
.title{font-size:28px;font-weight:700;color:#4F46E5;margin-bottom:8px}
.subtitle{font-size:14px;color:#64748B}
.section{margin-bottom:40px}
.section-title{font-size:20px;font-weight:700;margin-bottom:20px;padding-bottom:10px;border-bottom:2px solid #E2E8F0}
.stats-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:15px;margin-bottom:30px}
.stat-box{background:#F8FAFC;padding:20px;border-radius:12px;text-align:center;border:1px solid #E2E8F0}
.stat-value{font-size:28px;font-weight:700;color:#4F46E5}
.stat-label{font-size:11px;color:#64748B;text-transform:uppercase}
.progress-bar{height:20px;background:#E2E8F0;border-radius:10px;overflow:hidden;margin:10px 0}
.progress-fill{height:100%;background:linear-gradient(90deg,#4F46E5,#818CF8);border-radius:10px}
.task-item{display:flex;align-items:flex-start;gap:10px;padding:12px;background:#F8FAFC;border-radius:8px;margin-bottom:8px;border:1px solid #E2E8F0}
.task-status{font-size:16px}
.task-content{flex:1}
.task-title{font-weight:600;font-size:14px;margin-bottom:4px}
.task-meta{font-size:12px;color:#64748B}
.task-links-row{font-size:11px;color:#4F46E5;margin-top:4px}
.task-completed{opacity:0.7}.task-completed .task-title{text-decoration:line-through}
.urgency-tag{font-size:11px;padding:2px 8px;border-radius:4px;display:inline-block;margin-bottom:4px}
.urgency-overdue{background:#FEE2E2;color:#EF4444}
.urgency-critical{background:#FFEDD5;color:#F97316}
.urgency-warning{background:#FEF9C3;color:#EAB308}
.cat-card{background:#FFF;border:1px solid #E2E8F0;border-radius:12px;padding:20px;border-left:4px solid var(--c)}
.cat-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:15px}
.cat-progress{height:8px;background:#E2E8F0;border-radius:4px;overflow:hidden;margin-top:10px}
.cat-progress-fill{height:100%;border-radius:4px}
.roadmap-container{position:relative;padding-left:30px}
.roadmap-line{position:absolute;left:10px;top:0;bottom:0;width:4px;background:linear-gradient(to bottom,#10B981,#4F46E5);border-radius:2px}
.checkpoint{position:relative;margin-bottom:25px;padding-left:30px}
.cp-marker{position:absolute;left:-30px;top:0;width:24px;height:24px;background:#FFF;border:4px solid #E2E8F0;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700}
.cp-done .cp-marker{background:#10B981;border-color:#10B981;color:white}
.cp-current .cp-marker{border-color:#4F46E5;background:#4F46E5;color:white}
.cp-content{background:#F8FAFC;padding:15px;border-radius:8px;border:1px solid #E2E8F0}
.cp-title{font-weight:600;margin-bottom:5px}
.cp-desc{font-size:13px;color:#64748B}
.cp-goal .cp-marker{width:32px;height:32px;left:-34px;background:linear-gradient(135deg,#F59E0B,#EC4899);border:none;font-size:16px}
.cp-goal .cp-content{background:linear-gradient(135deg,#FEF3C7,#FCE7F3);border-color:#F59E0B}
.footer{margin-top:60px;padding-top:20px;border-top:1px solid #E2E8F0;text-align:center;font-size:12px;color:#94A3B8}
.print-btn{position:fixed;bottom:20px;right:20px;background:#4F46E5;color:white;border:none;padding:15px 30px;border-radius:30px;font-size:16px;cursor:pointer;box-shadow:0 4px 15px rgba(79,70,229,0.4)}
</style></head><body>
<button class="print-btn no-print" onclick="window.print()">📄 Save as PDF</button>
<div class="header">
<h1 class="title">⚡ Productivity Report</h1>
<p class="subtitle">Personal Progress Dashboard</p>
<p style="font-size:16px;color:#64748B;margin-top:8px">Generated on ${date}</p>
</div>

<div class="section">
<h2 class="section-title">📊 Overview</h2>
<div class="stats-grid">
<div class="stat-box"><div class="stat-value">${stats.totalActive}</div><div class="stat-label">Active Tasks</div></div>
<div class="stat-box"><div class="stat-value">${stats.completedTasks}</div><div class="stat-label">Completed</div></div>
<div class="stat-box"><div class="stat-value">${overdueTasks.length}</div><div class="stat-label">Overdue</div></div>
<div class="stat-box"><div class="stat-value">${stats.overallProgress}%</div><div class="stat-label">Progress</div></div>
</div>
<div style="display:flex;justify-content:space-between;margin-bottom:8px">
<span style="font-weight:600">Overall Completion</span>
<span style="color:#4F46E5;font-weight:700">${stats.overallProgress}%</span>
</div>
<div class="progress-bar"><div class="progress-fill" style="width:${stats.overallProgress}%"></div></div>
</div>

${overdueTasks.length > 0 ? `
<div class="section">
<h2 class="section-title">🔴 Overdue Tasks</h2>
${overdueTasks.map(t => `
<div class="task-item">
<span class="task-status">🔴</span>
<div class="task-content">
<div class="task-title">${t.title}</div>
<div class="task-meta">Due: ${Utils.formatDateTime(t.dueDate)} • ${Utils.getUrgencyText(t.dueDate)}</div>
</div></div>`).join('')}
</div>` : ''}

<div class="section">
<h2 class="section-title">📁 Categories</h2>
<div class="cat-grid">${this.generateCategoriesPDF()}</div>
</div>

<div class="page-break"></div>

<div class="section">
<h2 class="section-title">🎯 Roadmap to ${AppState.roadmap.finalGoal}</h2>
<div class="roadmap-container">
<div class="roadmap-line"></div>
${this.generateRoadmapPDF()}
</div></div>

<div class="page-break"></div>

<div class="section">
<h2 class="section-title">📋 All Tasks</h2>
${this.generateDetailedTasksPDF()}
</div>

${archivedTasks.length > 0 ? `
<div class="section">
<h2 class="section-title">📦 Recently Archived (${archivedTasks.length})</h2>
${archivedTasks.slice(0, 10).map(t => `
<div class="task-item task-completed">
<span class="task-status">📦</span>
<div class="task-content">
<div class="task-title">${t.title}</div>
<div class="task-meta">Archived: ${Utils.formatDateTime(t.archivedAt)}${t.links.length > 0 ? ` • ${t.links.length} link(s)` : ''}</div>
${t.links.length > 0 ? `<div class="task-links-row">🔗 ${t.links.map(l => l.label).join(', ')}</div>` : ''}
</div></div>`).join('')}
</div>` : ''}

<div class="footer">
<p>Generated by Personal Productivity Dashboard v3.0</p>
<p>Keep pushing forward! 🚀</p>
</div></body></html>`;
    },

    /** Calculate stats for PDF */
    calculateStatistics() {
        const active = AppState.tasks.filter(t => !t.archivedAt);
        const totalActive = active.length;
        const completedTasks = active.filter(t => t.status === 'completed').length;

        let totalSub = 0, completedSub = 0;
        active.forEach(t => {
            if (t.subtasks.length > 0) {
                totalSub += t.subtasks.length;
                completedSub += t.subtasks.filter(s => s.completed).length;
            } else {
                totalSub += 1;
                if (t.status === 'completed') completedSub += 1;
            }
        });
        totalSub += AppState.notes.length;
        completedSub += AppState.notes.filter(n => n.completed).length;

        return {
            totalActive,
            completedTasks,
            overallProgress: Utils.calculateProgress(completedSub, totalSub)
        };
    },

    /** Generate categories HTML for PDF */
    generateCategoriesPDF() {
        return AppState.categories.map(cat => {
            let completed = 0, total = 0;
            if (cat.type === 'notes') {
                const notes = AppState.notes.filter(n => n.categoryId === cat.id);
                total = notes.length;
                completed = notes.filter(n => n.completed).length;
            } else {
                AppState.tasks.filter(t => t.categoryId === cat.id && !t.archivedAt).forEach(t => {
                    if (t.subtasks.length > 0) {
                        total += t.subtasks.length;
                        completed += t.subtasks.filter(s => s.completed).length;
                    } else { total += 1; if (t.status === 'completed') completed += 1; }
                });
            }
            const progress = Utils.calculateProgress(completed, total);
            return `<div class="cat-card" style="--c:${cat.color}">
<div style="display:flex;align-items:center;gap:10px;margin-bottom:15px">
<span style="font-size:24px">${cat.icon}</span>
<span style="font-weight:600;font-size:16px">${cat.name}</span>
<span style="font-size:10px;padding:2px 6px;background:#F1F5F9;border-radius:4px;color:#64748B">${cat.type === 'notes' ? 'Notes' : 'Kanban'}</span>
</div>
<div style="display:flex;justify-content:space-between;font-size:13px;color:#64748B">
<span>${completed}/${total}</span><span>${progress}%</span></div>
<div class="cat-progress"><div class="cat-progress-fill" style="width:${progress}%;background:${cat.color}"></div></div>
</div>`;
        }).join('');
    },

    /** Generate roadmap HTML for PDF */
    generateRoadmapPDF() {
        const cps = [...AppState.roadmap.checkpoints].sort((a, b) => a.order - b.order);
        let html = cps.map((cp, i) => {
            const isCurrent = !cp.completed && (i === 0 || cps[i - 1]?.completed);
            return `<div class="checkpoint ${cp.completed ? 'cp-done' : ''} ${isCurrent ? 'cp-current' : ''}">
<div class="cp-marker">${cp.completed ? '✓' : (i + 1)}</div>
<div class="cp-content"><div class="cp-title">${cp.title}</div>
${cp.description ? `<div class="cp-desc">${cp.description}</div>` : ''}
</div></div>`;
        }).join('');

        html += `<div class="checkpoint cp-goal">
<div class="cp-marker">🎯</div>
<div class="cp-content"><div class="cp-title">${AppState.roadmap.finalGoal}</div>
<div class="cp-desc">Your ultimate goal!</div></div></div>`;
        return html;
    },

    /** Generate detailed tasks HTML for PDF */
    generateDetailedTasksPDF() {
        return AppState.categories.map(cat => {
            if (cat.type === 'notes') {
                const notes = AppState.notes.filter(n => n.categoryId === cat.id);
                if (!notes.length) return '';
                return `<div style="margin-bottom:30px">
<h3 style="font-size:16px;margin-bottom:15px;color:${cat.color}">${cat.icon} ${cat.name} <span style="font-size:12px;color:#94A3B8">(Notes)</span></h3>
${notes.map(n => `<div class="task-item ${n.completed ? 'task-completed' : ''}">
<span class="task-status">${n.completed ? '✅' : '📝'}</span>
<div class="task-content"><div class="task-title">${n.title}</div>
${n.content ? `<div class="task-meta">${n.content}</div>` : ''}</div></div>`).join('')}</div>`;
            }

            const tasks = AppState.tasks.filter(t => t.categoryId === cat.id && !t.archivedAt);
            if (!tasks.length) return '';

            return `<div style="margin-bottom:30px">
<h3 style="font-size:16px;margin-bottom:15px;color:${cat.color}">${cat.icon} ${cat.name}</h3>
${tasks.map(t => {
    const pd = Utils.calculateTaskProgressWithLinks(t);
    const progress = Utils.calculateProgress(pd.completed, pd.total);
    const urgency = Utils.getUrgency(t.dueDate);

    return `<div class="task-item ${t.status === 'completed' ? 'task-completed' : ''}">
<span class="task-status">${t.status === 'completed' ? '✅' : t.status === 'inProgress' ? '🔄' : '📋'}</span>
<div class="task-content">
<div class="task-title">${t.title}</div>
${t.dueDate ? `<span class="urgency-tag urgency-${urgency}">${Utils.getUrgencyIcon(urgency)} ${Utils.getUrgencyText(t.dueDate)}</span>` : ''}
<div class="task-meta">
${Utils.getStatusLabel(t.status)}
${t.estimatedTime ? ` • ${t.estimatedTime}` : ''}
${pd.total > 0 ? ` • ${progress}%` : ''}
${t.dueDate ? ` • Due: ${Utils.formatDateTime(t.dueDate)}` : ''}
</div>
${t.links.length > 0 ? `<div class="task-links-row">🔗 ${t.links.map(l => `${l.label}`).join(', ')}</div>` : ''}
${t.subtasks.length > 0 ? `<div style="margin-top:8px;padding-left:10px;border-left:2px solid #E2E8F0">
${t.subtasks.map(s => `<div style="font-size:12px;padding:2px 0;${s.completed ? 'text-decoration:line-through;color:#94A3B8' : ''}">
${s.completed ? '✓' : '○'} ${s.title}</div>`).join('')}</div>` : ''}
</div></div>`;
}).join('')}</div>`;
        }).join('');
    }
};

/* ─────────────────────────────────
   INITIALIZE ON DOM READY
   ───────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => App.init());