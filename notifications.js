/**
 * =============================================
 * NOTIFICATIONS.JS - Notification System v3.0
 * 
 * Handles:
 * - In-app notification center (bell icon)
 * - Browser push notifications (Notification API)
 * - Due date checking (runs every 60 seconds)
 * - Notification persistence in localStorage
 * - Overdue detection on app startup
 * - Custom per-task notification timing
 * =============================================
 */

const Notifications = {

    /* ─────────────────────────────────
       INITIALIZATION
       Setup event listeners and load state
       ───────────────────────────────── */
    init() {
        this.setupEventListeners();
        this.updateBadge();
    },

    /** Attach click handlers for notification panel */
    setupEventListeners() {
        // Toggle notification panel on bell click
        document.getElementById('notificationBtn').addEventListener('click', (e) => {
            e.stopPropagation();
            this.togglePanel();
        });

        // Clear all notifications button
        document.getElementById('clearAllNotifications').addEventListener('click', () => {
            this.clearAll();
        });

        // Close panel when clicking outside
        document.addEventListener('click', (e) => {
            const panel = document.getElementById('notificationPanel');
            const btn = document.getElementById('notificationBtn');
            if (panel.classList.contains('active') &&
                !panel.contains(e.target) &&
                !btn.contains(e.target)) {
                panel.classList.remove('active');
            }
        });
    },

    /* ─────────────────────────────────
       BROWSER NOTIFICATION PERMISSION
       Request permission from the user
       ───────────────────────────────── */
    requestPermission() {
        if (!('Notification' in window)) {
            Utils.showToast('❌ Browser notifications not supported');
            return;
        }

        Notification.requestPermission().then(permission => {
            AppState.settings.notificationsPermission = permission;
            App.saveAllData();

            if (permission === 'granted') {
                Utils.showToast('✅ Notifications enabled!');
                // Send a test notification
                this.sendBrowserNotification('Test', 'Notifications are working! 🎉');
            } else if (permission === 'denied') {
                Utils.showToast('❌ Notifications blocked. Enable in browser settings.');
            } else {
                Utils.showToast('⚠️ Notification permission dismissed');
            }
        });
    },

    /* ─────────────────────────────────
       CORE: CHECK ALL TASKS FOR DUE DATES
       Called every 60 seconds + on app startup
       ───────────────────────────────── */
    checkAllTasks() {
        const now = new Date();

        // Only check active (non-archived) tasks with due dates
        const tasksWithDue = AppState.tasks.filter(t =>
            !t.archivedAt &&
            t.dueDate &&
            t.status !== 'completed'
        );

        tasksWithDue.forEach(task => {
            const dueDate = new Date(task.dueDate);
            const notifyHours = task.notifyBefore || AppState.settings.defaultNotifyBefore;
            const notifyTime = new Date(dueDate.getTime() - (notifyHours * 60 * 60 * 1000));

            // Check if we should fire notification
            // Condition: current time >= notify time AND not already notified
            if (now >= notifyTime && !task.notified) {
                this.fireNotification(task);
                // Mark task as notified to prevent duplicate notifications
                task.notified = true;
                App.saveAllData();
            }

            // Check for overdue tasks that might not have a notification yet
            if (now > dueDate) {
                this.ensureOverdueNotification(task);
            }
        });

        // Update the badge count and panel
        this.updateBadge();
        this.renderPanel();
    },

    /* ─────────────────────────────────
       FIRE A NOTIFICATION
       Creates in-app + browser notification
       ───────────────────────────────── */
    fireNotification(task) {
        const urgency = Utils.getUrgency(task.dueDate);
        const category = AppState.categories.find(c => c.id === task.categoryId);

        // Create in-app notification object
        const notification = {
            id: Utils.generateId('notif'),
            taskId: task.id,
            taskTitle: task.title,
            categoryName: category ? category.name : 'Unknown',
            categoryIcon: category ? category.icon : '📋',
            type: urgency,
            dueDate: task.dueDate,
            message: Utils.getUrgencyText(task.dueDate),
            createdAt: new Date().toISOString(),
            dismissed: false
        };

        // Check if notification for this task already exists
        const existingIndex = AppState.notifications.findIndex(n =>
            n.taskId === task.id && !n.dismissed
        );

        if (existingIndex >= 0) {
            // Update existing notification with new urgency
            AppState.notifications[existingIndex] = notification;
        } else {
            // Add new notification
            AppState.notifications.push(notification);
        }

        App.saveAllData();

        // Send browser push notification if enabled
        if (AppState.settings.notificationsEnabled &&
            'Notification' in window &&
            Notification.permission === 'granted') {

            const title = urgency === 'overdue'
                ? `🔴 OVERDUE: ${task.title}`
                : `⏰ Due Soon: ${task.title}`;

            const body = `${Utils.getUrgencyText(task.dueDate)}\n${category ? category.icon + ' ' + category.name : ''}`;

            this.sendBrowserNotification(title, body);
        }
    },

    /** Ensure overdue tasks have a notification entry */
    ensureOverdueNotification(task) {
        const existing = AppState.notifications.find(n =>
            n.taskId === task.id && !n.dismissed
        );

        if (existing) {
            // Update type to overdue if it changed
            if (existing.type !== 'overdue') {
                existing.type = 'overdue';
                existing.message = Utils.getUrgencyText(task.dueDate);
                App.saveAllData();
            }
        } else {
            // Create overdue notification
            this.fireNotification(task);
        }
    },

    /* ─────────────────────────────────
       SEND BROWSER PUSH NOTIFICATION
       Uses the Notification API
       ───────────────────────────────── */
    sendBrowserNotification(title, body) {
        try {
            const notif = new Notification(title, {
                body: body,
                icon: 'icons/icon.png',
                badge: 'icons/icon.png',
                requireInteraction: true,  // Stays until user clicks
                tag: title  // Prevents duplicate notifications with same tag
            });

            // When user clicks the notification, focus the app
            notif.onclick = () => {
                window.focus();
                notif.close();
            };
        } catch (e) {
            console.error('Browser notification error:', e);
        }
    },

    /* ─────────────────────────────────
       NOTIFICATION PANEL UI
       Toggle, render, and manage the panel
       ───────────────────────────────── */

    /** Toggle notification panel visibility */
    togglePanel() {
        const panel = document.getElementById('notificationPanel');
        panel.classList.toggle('active');

        if (panel.classList.contains('active')) {
            this.renderPanel();
        }
    },

    /** Render all notifications in the panel */
    renderPanel() {
        const list = document.getElementById('notificationList');

        // Get active (non-dismissed) notifications sorted by urgency
        const active = AppState.notifications
            .filter(n => !n.dismissed)
            .sort((a, b) => {
                // Sort: overdue first, then by due date (soonest first)
                const urgencyOrder = { 'overdue': 0, 'critical': 1, 'warning': 2, 'upcoming': 3, 'normal': 4 };
                const aOrder = urgencyOrder[a.type] ?? 5;
                const bOrder = urgencyOrder[b.type] ?? 5;
                if (aOrder !== bOrder) return aOrder - bOrder;
                return new Date(a.dueDate) - new Date(b.dueDate);
            });

        if (active.length === 0) {
            list.innerHTML = `
                <div class="notification-empty">
                    <p>✨ All clear! No notifications.</p>
                </div>
            `;
            return;
        }

        list.innerHTML = active.map(notif => {
            // Recalculate urgency text in case time has passed
            const currentUrgency = Utils.getUrgency(notif.dueDate);
            const urgencyText = Utils.getUrgencyText(notif.dueDate);
            const urgencyIcon = Utils.getUrgencyIcon(currentUrgency);

            return `
                <div class="notification-item ${currentUrgency}" data-notif-id="${notif.id}" data-task-id="${notif.taskId}">
                    <span class="notification-icon">${urgencyIcon}</span>
                    <div class="notification-content">
                        <div class="notification-title">${notif.taskTitle}</div>
                        <div class="notification-meta">
                            ${urgencyText} • ${notif.categoryIcon} ${notif.categoryName}
                        </div>
                        <div class="notification-meta">
                            Due: ${Utils.formatDateTime(notif.dueDate)}
                        </div>
                    </div>
                    <button class="notification-dismiss" data-dismiss-id="${notif.id}" title="Dismiss">×</button>
                </div>
            `;
        }).join('');

        // Attach click handlers to each notification item
        list.querySelectorAll('.notification-item').forEach(item => {
            // Click notification to go to task
            item.addEventListener('click', (e) => {
                if (e.target.classList.contains('notification-dismiss')) return;
                const taskId = item.getAttribute('data-task-id');
                this.goToTask(taskId);
            });
        });

        // Attach dismiss handlers
        list.querySelectorAll('.notification-dismiss').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const notifId = btn.getAttribute('data-dismiss-id');
                this.dismiss(notifId);
            });
        });
    },

    /** Navigate to a task from notification */
    goToTask(taskId) {
        const task = AppState.tasks.find(t => t.id === taskId);
        if (!task) {
            Utils.showToast('Task not found');
            return;
        }

        // Close notification panel
        document.getElementById('notificationPanel').classList.remove('active');

        // Open the task's category board then the task detail
        const category = AppState.categories.find(c => c.id === task.categoryId);
        if (category && category.type === 'kanban') {
            Tasks.openTaskBoard(task.categoryId);
            // Small delay to let board render, then open task detail
            setTimeout(() => {
                Tasks.openTaskDetail(task.id);
            }, 300);
        }
    },

    /* ─────────────────────────────────
       NOTIFICATION MANAGEMENT
       Dismiss, clear, update badge
       ───────────────────────────────── */

    /** Dismiss a single notification */
    dismiss(notifId) {
        const notif = AppState.notifications.find(n => n.id === notifId);
        if (notif) {
            notif.dismissed = true;
            App.saveAllData();
            this.renderPanel();
            this.updateBadge();
        }
    },

    /** Clear all notifications */
    clearAll() {
        AppState.notifications.forEach(n => n.dismissed = true);
        App.saveAllData();
        this.renderPanel();
        this.updateBadge();
        Utils.showToast('All notifications cleared');
    },

    /** Update the badge count on the bell icon */
    updateBadge() {
        const badge = document.getElementById('notificationBadge');
        const activeCount = AppState.notifications.filter(n => !n.dismissed).length;

        badge.textContent = activeCount;

        if (activeCount === 0) {
            badge.classList.add('hidden');
        } else {
            badge.classList.remove('hidden');
        }
    },

    /**
     * Reset notification status for a task
     * Called when due date changes so notification can fire again
     */
    resetTaskNotification(taskId) {
        const task = AppState.tasks.find(t => t.id === taskId);
        if (task) {
            task.notified = false;
        }

        // Remove existing notifications for this task
        AppState.notifications = AppState.notifications.filter(n =>
            n.taskId !== taskId || n.dismissed
        );

        App.saveAllData();
        this.updateBadge();
    }
};