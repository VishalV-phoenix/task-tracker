/**
 * =============================================
 * ARCHIVE.JS - Archive System v3.0
 * 
 * Handles:
 * - Auto-archiving completed tasks after X days
 * - Archive viewer (search, filter, sort)
 * - Restore archived tasks
 * - Delete individual/bulk archived tasks
 * - Archive grouped by month
 * - Links preserved and accessible in archive
 * =============================================
 */

const Archive = {

    /* ─────────────────────────────────
       INITIALIZATION
       ───────────────────────────────── */
    init() {
        this.setupEventListeners();
    },

    /** Attach event listeners for archive UI */
    setupEventListeners() {
        // Close archive modal
        document.getElementById('closeArchiveModal').addEventListener('click', () => {
            App.closeModal('archiveModal');
        });

        // View archive from kanban board
        document.getElementById('viewArchiveBtn').addEventListener('click', () => {
            this.openArchiveModal();
        });

        // Archive search input
        document.getElementById('archiveSearch').addEventListener('input',
            this.debounce(() => this.renderArchiveList(), 300)
        );

        // Archive sort change
        document.getElementById('archiveSort').addEventListener('change', () => {
            this.renderArchiveList();
        });

        // Delete old archives button
        document.getElementById('deleteOldArchives').addEventListener('click', () => {
            this.openDeleteOldModal();
        });

        // Delete old archives modal
        document.getElementById('closeDeleteOldArchivesModal').addEventListener('click', () => {
            App.closeModal('deleteOldArchivesModal');
        });
        document.getElementById('cancelDeleteOld').addEventListener('click', () => {
            App.closeModal('deleteOldArchivesModal');
        });
        document.getElementById('confirmDeleteOld').addEventListener('click', () => {
            this.executeDeleteOld();
        });
        document.getElementById('deleteOlderThan').addEventListener('change', () => {
            this.updateDeleteOldCount();
        });

        // Archive settings button (placeholder)
        document.getElementById('archiveSettingsBtn').addEventListener('click', () => {
            App.closeModal('archiveModal');
            App.openSettingsModal();
        });
    },

    /** Simple debounce helper for search input */
    debounce(func, wait) {
        let timeout;
        return function (...args) {
            clearTimeout(timeout);
            timeout = setTimeout(() => func.apply(this, args), wait);
        };
    },

    /* ─────────────────────────────────
       AUTO-ARCHIVE
       Runs on app startup
       Moves completed tasks older than X days
       ───────────────────────────────── */
    autoArchive() {
        const archiveDays = AppState.settings.autoArchiveDays || 7;
        const now = new Date();
        let archiveCount = 0;

        AppState.tasks.forEach(task => {
            // Only archive tasks that are:
            // 1. Completed
            // 2. Not already archived
            // 3. completedAt is older than archiveDays
            if (task.status === 'completed' &&
                !task.archivedAt &&
                task.completedAt) {

                const completedDate = new Date(task.completedAt);
                const daysSinceCompleted = (now - completedDate) / (1000 * 60 * 60 * 24);

                if (daysSinceCompleted >= archiveDays) {
                    task.archivedAt = now.toISOString();
                    archiveCount++;
                }
            }
        });

        if (archiveCount > 0) {
            App.saveAllData();
            console.log(`Auto-archived ${archiveCount} task(s)`);
        }
    },

    /* ─────────────────────────────────
       ARCHIVE VIEWER MODAL
       Open and render the archive
       ───────────────────────────────── */
    openArchiveModal() {
        this.renderArchiveList();
        this.updateArchiveCount();
        App.openModal('archiveModal');
    },

    /** Update archive count shown on button in completed column */
    updateArchiveCount() {
        const count = AppState.tasks.filter(t => t.archivedAt).length;
        const countEl = document.getElementById('archiveCount');
        if (countEl) countEl.textContent = count;
    },

    /** Render the archive list with search, filter, sort, grouped by month */
    renderArchiveList() {
        const container = document.getElementById('archiveList');
        const searchQuery = document.getElementById('archiveSearch').value.toLowerCase().trim();
        const sortOrder = document.getElementById('archiveSort').value;

        // Get all archived tasks
        let archived = AppState.tasks.filter(t => t.archivedAt);

        // Apply search filter
        if (searchQuery) {
            archived = archived.filter(t =>
                t.title.toLowerCase().includes(searchQuery) ||
                (t.description && t.description.toLowerCase().includes(searchQuery)) ||
                t.links.some(l => l.label.toLowerCase().includes(searchQuery))
            );
        }

        // Apply sort
        switch (sortOrder) {
            case 'newest':
                archived.sort((a, b) => new Date(b.archivedAt) - new Date(a.archivedAt));
                break;
            case 'oldest':
                archived.sort((a, b) => new Date(a.archivedAt) - new Date(b.archivedAt));
                break;
            case 'name':
                archived.sort((a, b) => a.title.localeCompare(b.title));
                break;
        }

        // Show empty state if no results
        if (archived.length === 0) {
            container.innerHTML = `
                <div class="archive-empty">
                    <p style="font-size: 3rem; margin-bottom: 16px;">📦</p>
                    <p>${searchQuery ? 'No matching archived tasks' : 'No archived tasks yet'}</p>
                    <p style="font-size: 0.8rem; margin-top: 8px;">
                        Completed tasks are automatically archived after ${AppState.settings.autoArchiveDays} days
                    </p>
                </div>
            `;
            return;
        }

        // Group by month
        const groups = this.groupByMonth(archived);

        // Render grouped list
        container.innerHTML = Object.entries(groups).map(([monthKey, tasks]) => `
            <div class="archive-month-group">
                <div class="archive-month-header">
                    ${monthKey} (${tasks.length} task${tasks.length > 1 ? 's' : ''})
                </div>
                ${tasks.map(task => this.renderArchiveItem(task)).join('')}
            </div>
        `).join('');

        // Attach event listeners to rendered items
        this.attachArchiveItemListeners();
    },

    /** Group archived tasks by month/year */
    groupByMonth(tasks) {
        const groups = {};
        tasks.forEach(task => {
            const date = new Date(task.archivedAt);
            const key = date.toLocaleDateString('en-US', { year: 'numeric', month: 'long' });
            if (!groups[key]) groups[key] = [];
            groups[key].push(task);
        });
        return groups;
    },

    /** Render a single archive item */
    renderArchiveItem(task) {
        const category = AppState.categories.find(c => c.id === task.categoryId);
        const completedDate = task.completedAt ? Utils.formatDateTime(task.completedAt) : 'Unknown';

        return `
            <div class="archive-item" data-task-id="${task.id}">
                <div class="archive-item-header">
                    <span class="archive-item-title">${task.title}</span>
                    <span class="archive-item-date">Completed: ${completedDate}</span>
                </div>

                ${task.description ? `<p style="font-size: 0.8125rem; color: var(--text-secondary); margin-bottom: 8px;">${task.description}</p>` : ''}

                <div class="archive-item-category">
                    ${category ? `${category.icon} ${category.name}` : 'Unknown category'}
                    ${task.subtasks.length > 0 ? ` • ${task.subtasks.filter(s => s.completed).length}/${task.subtasks.length} subtasks` : ''}
                    ${task.dueDate ? ` • Was due: ${Utils.formatDateTime(task.dueDate)}` : ''}
                </div>

                ${task.links.length > 0 ? `
                    <div class="archive-item-links">
                        ${task.links.map(link => {
                            const detected = Utils.detectLinkType(link.url);
                            return `
                                <a class="archive-link"
                                   href="${link.url}"
                                   target="_blank"
                                   rel="noopener noreferrer"
                                   title="${link.url}">
                                    ${detected.icon} ${link.label}
                                </a>
                            `;
                        }).join('')}
                    </div>
                ` : ''}

                <div class="archive-item-actions">
                    <button class="btn-restore" data-restore-id="${task.id}">↩️ Restore</button>
                    <button class="btn-delete-archive" data-delete-id="${task.id}">🗑️ Delete</button>
                </div>
            </div>
        `;
    },

    /** Attach click listeners to archive items */
    attachArchiveItemListeners() {
        // Restore buttons
        document.querySelectorAll('.btn-restore').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const taskId = btn.getAttribute('data-restore-id');
                this.restoreTask(taskId);
            });
        });

        // Delete buttons
        document.querySelectorAll('.btn-delete-archive').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const taskId = btn.getAttribute('data-delete-id');
                this.deleteArchivedTask(taskId);
            });
        });
    },

    /* ─────────────────────────────────
       ARCHIVE ACTIONS
       Restore, delete individual, delete old
       ───────────────────────────────── */

    /** Restore an archived task back to Completed status */
    restoreTask(taskId) {
        const task = AppState.tasks.find(t => t.id === taskId);
        if (!task) return;

        // Remove archived state, keep completed status
        task.archivedAt = null;
        App.saveAllData();

        this.renderArchiveList();
        this.updateArchiveCount();
        Utils.showToast(`✅ "${task.title}" restored to Completed`);
    },

    /** Permanently delete an archived task */
    deleteArchivedTask(taskId) {
        if (!confirm('Permanently delete this task? This cannot be undone.')) return;

        // Clean up linked references in other tasks
        AppState.tasks.forEach(t => {
            if (t.linkedTaskIds) {
                t.linkedTaskIds = t.linkedTaskIds.filter(id => id !== taskId);
            }
        });

        // Remove the task
        AppState.tasks = AppState.tasks.filter(t => t.id !== taskId);

        // Remove any notifications for this task
        AppState.notifications = AppState.notifications.filter(n => n.taskId !== taskId);

        App.saveAllData();
        this.renderArchiveList();
        this.updateArchiveCount();
        Utils.showToast('🗑️ Task permanently deleted');
    },

    /* ─────────────────────────────────
       DELETE OLD ARCHIVES MODAL
       Bulk delete archived tasks by age
       ───────────────────────────────── */

    /** Open the delete old archives modal */
    openDeleteOldModal() {
        this.updateDeleteOldCount();
        App.openModal('deleteOldArchivesModal');
    },

    /** Update the count of tasks that would be deleted */
    updateDeleteOldCount() {
        const days = parseInt(document.getElementById('deleteOlderThan').value);
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - days);

        const count = AppState.tasks.filter(t =>
            t.archivedAt && new Date(t.archivedAt) < cutoff
        ).length;

        document.getElementById('deleteOldCount').textContent =
            `${count} task${count !== 1 ? 's' : ''} will be permanently deleted`;
    },

    /** Execute the bulk delete of old archives */
    executeDeleteOld() {
        const days = parseInt(document.getElementById('deleteOlderThan').value);
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - days);

        const toDelete = AppState.tasks.filter(t =>
            t.archivedAt && new Date(t.archivedAt) < cutoff
        );

        if (toDelete.length === 0) {
            Utils.showToast('No tasks to delete');
            App.closeModal('deleteOldArchivesModal');
            return;
        }

        if (!confirm(`Permanently delete ${toDelete.length} archived task(s)?`)) return;

        // Collect IDs to delete
        const deleteIds = new Set(toDelete.map(t => t.id));

        // Clean up linked references
        AppState.tasks.forEach(t => {
            if (t.linkedTaskIds) {
                t.linkedTaskIds = t.linkedTaskIds.filter(id => !deleteIds.has(id));
            }
        });

        // Remove tasks
        AppState.tasks = AppState.tasks.filter(t => !deleteIds.has(t.id));

        // Remove notifications
        AppState.notifications = AppState.notifications.filter(n => !deleteIds.has(n.taskId));

        App.saveAllData();
        App.closeModal('deleteOldArchivesModal');
        this.renderArchiveList();
        this.updateArchiveCount();
        Utils.showToast(`🗑️ ${toDelete.length} old task(s) deleted`);
    }
};