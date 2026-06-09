/**
 * =============================================
 * TASKS.JS - Task Management v3.0
 *
 * Handles:
 * - Kanban board rendering (3 columns)
 * - Task creation, editing, deletion
 * - Due dates with urgency color coding
 * - Links system (up to 10 links per task)
 * - Subtask management with progress tracking
 * - Multi-task linking (any task to any task)
 * - Bulk operations (select, move, delete, set date)
 * - Long-press to enter selection mode
 * - Drag and drop between columns
 * - completedAt timestamp tracking
 * =============================================
 */

const Tasks = {
    /* ─────────────────────────────────
       STATE
       Track current view and selection mode
       ───────────────────────────────── */
    draggedTask: null,           // Task being dragged
    currentCategoryId: null,     // Currently open category
    selectionMode: false,        // Whether bulk select is active
    selectedTaskIds: new Set(),  // IDs of selected tasks
    longPressTimer: null,        // Timer for long-press detection
    tempLinks: [],               // Links being edited in task form
    currentTaskLinks: [],        // Saved links for current task

    /* ─────────────────────────────────
       INITIALIZATION
       ───────────────────────────────── */
    init() {
        this.setupEventListeners();
    },

    /** Attach all task-related event listeners */
    setupEventListeners() {
        // ── Task Board ──
        document.getElementById('closeTaskBoard').addEventListener('click', () => {
            this.exitSelectionMode();
            App.closeModal('taskBoardModal');
            Dashboard.renderCards();
            App.updateQuickStats();
        });

        document.getElementById('editCategoryBtn').addEventListener('click', () => {
            const cat = AppState.categories.find(c => c.id === this.currentCategoryId);
            if (cat) Dashboard.openCategoryModal(cat);
        });

        document.getElementById('addTaskFab').addEventListener('click', () => {
            this.openTaskDetail(null, this.currentCategoryId);
        });

        // ── Selection Mode ──
        document.getElementById('cancelSelection').addEventListener('click', () => {
            this.exitSelectionMode();
        });

        document.getElementById('selectAllTasks').addEventListener('click', () => {
            this.toggleSelectAll();
        });

        // ── Bulk Actions ──
        document.querySelectorAll('.btn-bulk').forEach(btn => {
            btn.addEventListener('click', () => {
                const action = btn.getAttribute('data-action');
                this.handleBulkAction(action);
            });
        });

        // ── Task Form ──
        document.getElementById('taskForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.saveTask();
        });
        document.getElementById('closeTaskDetail').addEventListener('click', () => {
            App.closeModal('taskDetailModal');
        });
        document.getElementById('cancelTaskBtn').addEventListener('click', () => {
            App.closeModal('taskDetailModal');
        });
        document.getElementById('deleteTaskBtn').addEventListener('click', () => {
            this.deleteTask();
        });

        // ── Subtasks ──
        document.getElementById('addSubtaskBtn').addEventListener('click', () => {
            this.addSubtaskInput();
        });

        // ── Links ──
        document.getElementById('addLinkBtn').addEventListener('click', () => {
            if (this.tempLinks.length >= 10) {
                Utils.showToast('Maximum 10 links per task');
                return;
            }
            App.openModal('addLinkModal');
        });

        document.getElementById('addLinkForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.saveLink();
        });
        document.getElementById('closeAddLinkModal').addEventListener('click', () => {
            App.closeModal('addLinkModal');
        });
        document.getElementById('cancelAddLink').addEventListener('click', () => {
            App.closeModal('addLinkModal');
        });

        // ── Due date change resets notification ──
        document.getElementById('taskDueDate').addEventListener('change', () => {
            this.updateProgressFromForm();
        });

        // ── Bulk Due Date Modal ──
        document.getElementById('closeBulkDueDateModal').addEventListener('click', () => {
            App.closeModal('bulkDueDateModal');
        });
        document.getElementById('cancelBulkDueDate').addEventListener('click', () => {
            App.closeModal('bulkDueDateModal');
        });
        document.getElementById('confirmBulkDueDate').addEventListener('click', () => {
            this.executeBulkSetDate();
        });

        // ── Drag and Drop for Columns ──
        this.setupDragAndDrop();
    },

    /* ─────────────────────────────────
       OPEN TASK BOARD
       Opens Kanban view for a category
       ───────────────────────────────── */
    openTaskBoard(categoryId) {
        this.currentCategoryId = categoryId;
        this.exitSelectionMode();

        const cat = AppState.categories.find(c => c.id === categoryId);
        if (!cat) return;

        document.getElementById('taskBoardTitle').textContent = cat.name;
        this.renderKanbanBoard(categoryId);
        Archive.updateArchiveCount();
        App.openModal('taskBoardModal');
    },

    /* ─────────────────────────────────
       RENDER KANBAN BOARD
       Renders all 3 columns with tasks
       ───────────────────────────────── */
    renderKanbanBoard(categoryId) {
        // Filter active (non-archived) tasks for this category
        const tasks = AppState.tasks.filter(t =>
            t.categoryId === categoryId && !t.archivedAt
        );

        const todo = tasks.filter(t => t.status === 'todo');
        const inProgress = tasks.filter(t => t.status === 'inProgress');
        const completed = tasks.filter(t => t.status === 'completed');

        this.renderColumn('todoTasks', todo);
        this.renderColumn('inProgressTasks', inProgress);
        this.renderColumn('completedTasks', completed);

        // Update column counts
        document.getElementById('todoCount').textContent = todo.length;
        document.getElementById('inProgressCount').textContent = inProgress.length;
        document.getElementById('completedCount').textContent = completed.length;
    },

    /** Render tasks into a single Kanban column */
    renderColumn(containerId, tasks) {
        const container = document.getElementById(containerId);
        container.innerHTML = '';

        if (tasks.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">📭</div>
                    <p class="empty-state-text">No tasks here</p>
                </div>
            `;
            return;
        }

        tasks.forEach(task => {
            container.appendChild(this.createTaskCard(task));
        });
    },

    /* ─────────────────────────────────
       CREATE TASK CARD ELEMENT
       Full card with due date, links, progress
       ───────────────────────────────── */
    createTaskCard(task) {
        const card = document.createElement('div');
        card.className = 'task-card';
        card.setAttribute('data-task-id', task.id);
        card.setAttribute('draggable', 'true');

        // Set urgency class for left border color
        const urgency = Utils.getUrgency(task.dueDate);
        if (task.status !== 'completed' && urgency !== 'none') {
            card.classList.add(`urgency-${urgency}`);
        }

        // Calculate progress including linked tasks
        const pd = Utils.calculateTaskProgressWithLinks(task);
        const progress = Utils.calculateProgress(pd.completed, pd.total);

        // Get linked task count
        const linkedCount = (task.linkedTaskIds || []).length;

        // Build due date HTML
        let dueDateHTML = '';
        if (task.dueDate && task.status !== 'completed') {
            const urgencyText = Utils.getUrgencyText(task.dueDate);
            const urgencyIcon = Utils.getUrgencyIcon(urgency);
            dueDateHTML = `<div class="task-card-due ${urgency}">${urgencyIcon} ${urgencyText}</div>`;
        }

        // Build link icons preview (first 4)
        let linkIconsHTML = '';
        if (task.links && task.links.length > 0) {
            linkIconsHTML = `
                <div class="task-card-link-icons">
                    ${task.links.slice(0, 4).map(link => {
                        const detected = Utils.detectLinkType(link.url);
                        return `<span class="task-card-link-icon" title="${link.label}">${detected.icon}</span>`;
                    }).join('')}
                    ${task.links.length > 4 ? `<span class="task-card-link-icon">+${task.links.length - 4}</span>` : ''}
                </div>
            `;
        }

        card.innerHTML = `
            <input type="checkbox" class="task-card-checkbox" data-task-id="${task.id}">
            <div class="task-card-header">
                <span class="task-card-title">${task.title}</span>
                <div class="task-card-links">
                    ${linkedCount > 0 ? `<span class="task-card-link" title="${linkedCount} linked task(s)">🔗 ${linkedCount}</span>` : ''}
                </div>
            </div>
            ${task.description ? `<p class="task-card-description">${task.description}</p>` : ''}
            ${dueDateHTML}
            ${linkIconsHTML}
            <div class="task-card-meta">
                <div class="task-card-progress">
                    ${pd.total > 0 ? `
                        <div class="mini-progress-bar">
                            <div class="mini-progress-fill" style="width: ${progress}%"></div>
                        </div>
                        <span>${progress}%</span>
                    ` : ''}
                </div>
                ${task.estimatedTime ? `<span>⏱ ${task.estimatedTime}</span>` : ''}
            </div>
        `;

        // ── Checkbox for selection mode ──
        const checkbox = card.querySelector('.task-card-checkbox');
        checkbox.addEventListener('change', (e) => {
            e.stopPropagation();
            if (e.target.checked) {
                this.selectedTaskIds.add(task.id);
            } else {
                this.selectedTaskIds.delete(task.id);
            }
            this.updateSelectionUI();
        });

        // ── Normal tap: open task detail ──
        card.addEventListener('click', (e) => {
            if (e.target === checkbox) return;
            if (this.selectionMode) {
                // In selection mode, tap toggles checkbox
                checkbox.checked = !checkbox.checked;
                if (checkbox.checked) {
                    this.selectedTaskIds.add(task.id);
                } else {
                    this.selectedTaskIds.delete(task.id);
                }
                this.updateSelectionUI();
                return;
            }
            this.openTaskDetail(task.id);
        });

        // ── Long press: enter selection mode ──
        card.addEventListener('touchstart', (e) => {
            this.longPressTimer = setTimeout(() => {
                this.enterSelectionMode();
                // Auto-select the long-pressed task
                this.selectedTaskIds.add(task.id);
                checkbox.checked = true;
                this.updateSelectionUI();
            }, 500);
        }, { passive: true });

        card.addEventListener('touchend', () => {
            clearTimeout(this.longPressTimer);
        });

        card.addEventListener('touchmove', () => {
            clearTimeout(this.longPressTimer);
        });

        // Desktop long press alternative (right click)
        card.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            if (!this.selectionMode) {
                this.enterSelectionMode();
                this.selectedTaskIds.add(task.id);
                checkbox.checked = true;
                this.updateSelectionUI();
            }
        });

        // ── Drag events ──
        card.addEventListener('dragstart', () => {
            if (this.selectionMode) return;
            this.draggedTask = task;
            card.classList.add('dragging');
        });
        card.addEventListener('dragend', () => {
            card.classList.remove('dragging');
            this.draggedTask = null;
        });

        return card;
    },

    /* ─────────────────────────────────
       DRAG AND DROP
       Drop tasks between kanban columns
       ───────────────────────────────── */
    setupDragAndDrop() {
        document.querySelectorAll('.column-tasks').forEach(column => {
            column.addEventListener('dragover', (e) => {
                e.preventDefault();
                column.parentElement.classList.add('drag-over');
            });
            column.addEventListener('dragleave', () => {
                column.parentElement.classList.remove('drag-over');
            });
            column.addEventListener('drop', (e) => {
                e.preventDefault();
                column.parentElement.classList.remove('drag-over');
                if (this.draggedTask) {
                    const newStatus = column.parentElement.getAttribute('data-status');
                    this.updateTaskStatus(this.draggedTask.id, newStatus);
                }
            });
        });
    },

    /**
     * Update a single task's status
     * Also sets completedAt timestamp when moved to completed
     */
    updateTaskStatus(taskId, newStatus) {
        const task = AppState.tasks.find(t => t.id === taskId);
        if (!task) return;

        task.status = newStatus;
        task.updatedAt = new Date().toISOString();

        // Track when task was completed (needed for auto-archive)
        if (newStatus === 'completed' && !task.completedAt) {
            task.completedAt = new Date().toISOString();
        } else if (newStatus !== 'completed') {
            // Reset completedAt if moved back out of completed
            task.completedAt = null;
        }

        App.saveAllData();
        this.renderKanbanBoard(this.currentCategoryId);
        Archive.updateArchiveCount();
    },

    /* ─────────────────────────────────
       SELECTION MODE
       Long-press to select multiple tasks
       ───────────────────────────────── */

    /** Activate bulk selection mode */
    enterSelectionMode() {
        this.selectionMode = true;
        this.selectedTaskIds.clear();

        // Show selection header, hide normal header elements
        document.getElementById('selectionHeader').classList.remove('hidden');

        // Add selection-mode class to kanban board
        document.getElementById('kanbanBoard').classList.add('selection-mode');

        // Show bulk action bar, hide FAB
        document.getElementById('bulkActionBar').classList.remove('hidden');
        document.getElementById('addTaskFab').classList.add('hidden');

        this.updateSelectionUI();
    },

    /** Exit bulk selection mode, reset state */
    exitSelectionMode() {
        this.selectionMode = false;
        this.selectedTaskIds.clear();

        document.getElementById('selectionHeader').classList.add('hidden');
        document.getElementById('kanbanBoard').classList.remove('selection-mode');
        document.getElementById('bulkActionBar').classList.add('hidden');
        document.getElementById('addTaskFab').classList.remove('hidden');

        // Uncheck all checkboxes
        document.querySelectorAll('.task-card-checkbox').forEach(cb => {
            cb.checked = false;
        });
    },

    /** Update selection count display and button states */
    updateSelectionUI() {
        const count = this.selectedTaskIds.size;
        document.getElementById('selectionCount').textContent =
            `${count} selected`;

        // Update select all button
        const allTasks = AppState.tasks.filter(
            t => t.categoryId === this.currentCategoryId && !t.archivedAt
        );
        const allSelected = allTasks.length > 0 && count === allTasks.length;
        document.getElementById('selectAllTasks').textContent =
            allSelected ? '☑ All' : '☐ All';

        // Enable/disable bulk action buttons
        const hasTasks = count > 0;
        document.querySelectorAll('.btn-bulk').forEach(btn => {
            btn.style.opacity = hasTasks ? '1' : '0.5';
        });

        // Update delete button text with count
        const deleteBtn = document.querySelector('.btn-bulk-delete');
        if (deleteBtn) {
            deleteBtn.textContent = count > 0 ? `🗑️ Delete (${count})` : '🗑️ Delete';
        }
    },

    /** Toggle select all / deselect all */
    toggleSelectAll() {
        const allTasks = AppState.tasks.filter(
            t => t.categoryId === this.currentCategoryId && !t.archivedAt
        );

        if (this.selectedTaskIds.size === allTasks.length) {
            // Deselect all
            this.selectedTaskIds.clear();
            document.querySelectorAll('.task-card-checkbox').forEach(cb => cb.checked = false);
        } else {
            // Select all
            allTasks.forEach(t => this.selectedTaskIds.add(t.id));
            document.querySelectorAll('.task-card-checkbox').forEach(cb => cb.checked = true);
        }
        this.updateSelectionUI();
    },

    /* ─────────────────────────────────
       BULK ACTIONS
       Move, set date, delete multiple tasks
       ───────────────────────────────── */
    handleBulkAction(action) {
        if (this.selectedTaskIds.size === 0) {
            Utils.showToast('No tasks selected');
            return;
        }

        switch (action) {
            case 'todo':
            case 'inProgress':
            case 'completed':
                this.bulkMoveToStatus(action);
                break;
            case 'setDate':
                this.openBulkDueDateModal();
                break;
            case 'delete':
                this.bulkDelete();
                break;
        }
    },

    /** Move all selected tasks to a status */
    bulkMoveToStatus(newStatus) {
        const count = this.selectedTaskIds.size;
        const statusLabel = Utils.getStatusLabel(newStatus);

        if (!confirm(`Move ${count} task(s) to "${statusLabel}"?`)) return;

        const now = new Date().toISOString();

        this.selectedTaskIds.forEach(taskId => {
            const task = AppState.tasks.find(t => t.id === taskId);
            if (task) {
                task.status = newStatus;
                task.updatedAt = now;

                // Handle completedAt timestamp
                if (newStatus === 'completed' && !task.completedAt) {
                    task.completedAt = now;
                } else if (newStatus !== 'completed') {
                    task.completedAt = null;
                }
            }
        });

        App.saveAllData();
        this.exitSelectionMode();
        this.renderKanbanBoard(this.currentCategoryId);
        Archive.updateArchiveCount();
        Utils.showToast(`✅ ${count} task(s) moved to ${statusLabel}`);
    },

    /** Open bulk due date modal */
    openBulkDueDateModal() {
        const count = this.selectedTaskIds.size;
        document.getElementById('bulkDueDateHint').textContent =
            `Set due date for ${count} task(s)`;

        // Pre-fill with default notify time
        document.getElementById('bulkNotifyBefore').value =
            AppState.settings.defaultNotifyBefore;

        // Clear date/time fields
        document.getElementById('bulkDueDate').value = '';
        document.getElementById('bulkDueTime').value = '';

        App.openModal('bulkDueDateModal');
    },

    /** Execute bulk set due date */
    executeBulkSetDate() {
        const dateStr = document.getElementById('bulkDueDate').value;
        const timeStr = document.getElementById('bulkDueTime').value;
        const notifyBefore = parseFloat(document.getElementById('bulkNotifyBefore').value) || 3;

        if (!dateStr) {
            Utils.showToast('Please select a date');
            return;
        }

        const dueDate = Utils.combineDateTimeToISO(dateStr, timeStr);
        const count = this.selectedTaskIds.size;
        const formatted = Utils.formatDateTime(dueDate);

        if (!confirm(`Set due date "${formatted}" for ${count} task(s)?`)) return;

        this.selectedTaskIds.forEach(taskId => {
            const task = AppState.tasks.find(t => t.id === taskId);
            if (task) {
                task.dueDate = dueDate;
                task.notifyBefore = notifyBefore;
                task.notified = false; // Reset so notification fires again
                task.updatedAt = new Date().toISOString();

                // Remove existing notification for this task so it re-fires
                Notifications.resetTaskNotification(taskId);
            }
        });

        App.saveAllData();
        App.closeModal('bulkDueDateModal');
        this.exitSelectionMode();
        this.renderKanbanBoard(this.currentCategoryId);
        Notifications.checkAllTasks();
        Utils.showToast(`📅 Due date set for ${count} task(s)`);
    },

    /** Delete all selected tasks */
    bulkDelete() {
        const count = this.selectedTaskIds.size;

        if (!confirm(`Permanently delete ${count} task(s)? This cannot be undone.`)) return;

        // Clean up linked references and notifications
        this.selectedTaskIds.forEach(taskId => {
            AppState.tasks.forEach(t => {
                if (t.linkedTaskIds) {
                    t.linkedTaskIds = t.linkedTaskIds.filter(id => id !== taskId);
                }
            });
            AppState.notifications = AppState.notifications.filter(n => n.taskId !== taskId);
        });

        // Remove the tasks
        AppState.tasks = AppState.tasks.filter(t => !this.selectedTaskIds.has(t.id));

        App.saveAllData();
        this.exitSelectionMode();
        this.renderKanbanBoard(this.currentCategoryId);
        Dashboard.renderCards();
        App.updateQuickStats();
        Notifications.updateBadge();
        Utils.showToast(`🗑️ ${count} task(s) deleted`);
    },

    /* ─────────────────────────────────
       TASK DETAIL MODAL
       Open for create (taskId=null) or edit
       ───────────────────────────────── */
    openTaskDetail(taskId, categoryId = null) {
        const form = document.getElementById('taskForm');
        const deleteBtn = document.getElementById('deleteTaskBtn');

        // Reset form
        form.reset();
        document.getElementById('subtasksList').innerHTML = '';
        this.tempLinks = [];
        this.renderLinksInForm();

        // Populate linked tasks dropdown
        this.populateLinkedTasksCheckboxes(taskId);

        if (taskId) {
            // ── Edit mode ──
            const task = AppState.tasks.find(t => t.id === taskId);
            if (!task) return;

            document.getElementById('taskId').value = task.id;
            document.getElementById('taskCategoryId').value = task.categoryId;
            document.getElementById('taskTitle').value = task.title;
            document.getElementById('taskDescription').value = task.description || '';
            document.getElementById('taskStatus').value = task.status;
            document.getElementById('taskDuration').value = task.estimatedTime || '';
            document.getElementById('taskNotifyBefore').value =
                task.notifyBefore || AppState.settings.defaultNotifyBefore;

            // Populate due date and time fields
            if (task.dueDate) {
                const parsed = Utils.parseISOToInputs(task.dueDate);
                document.getElementById('taskDueDate').value = parsed.date;
                document.getElementById('taskDueTime').value = parsed.time;
            } else {
                document.getElementById('taskDueDate').value = '';
                document.getElementById('taskDueTime').value = '';
            }

            // Check linked task checkboxes
            (task.linkedTaskIds || []).forEach(lid => {
                const cb = document.querySelector(`#linkedTasksSelect input[value="${lid}"]`);
                if (cb) cb.checked = true;
            });

            // Load links
            this.tempLinks = [...(task.links || [])];
            this.renderLinksInForm();

            // Load subtasks
            task.subtasks.forEach(sub => this.addSubtaskInput(sub));

            deleteBtn.style.display = 'block';
            this.updateProgressFromForm();
        } else {
            // ── Create mode ──
            document.getElementById('taskId').value = '';
            document.getElementById('taskCategoryId').value = categoryId || this.currentCategoryId;
            document.getElementById('taskNotifyBefore').value =
                AppState.settings.defaultNotifyBefore;
            deleteBtn.style.display = 'none';
            this.updateProgressFromForm();
        }

        App.openModal('taskDetailModal');
    },

    /* ─────────────────────────────────
       LINKED TASKS CHECKBOXES
       Shows ALL tasks from ALL categories
       ───────────────────────────────── */
    populateLinkedTasksCheckboxes(excludeTaskId) {
        const container = document.getElementById('linkedTasksSelect');
        container.innerHTML = '';

        // Group all kanban tasks by category, excluding current task
        const tasksByCategory = {};

        AppState.tasks.forEach(task => {
            if (task.id === excludeTaskId) return;
            const cat = AppState.categories.find(c => c.id === task.categoryId);
            if (!cat || cat.type === 'notes' || task.archivedAt) return;

            if (!tasksByCategory[task.categoryId]) {
                tasksByCategory[task.categoryId] = { category: cat, tasks: [] };
            }
            tasksByCategory[task.categoryId].tasks.push(task);
        });

        if (Object.keys(tasksByCategory).length === 0) {
            container.innerHTML = '<p class="empty-state-text">No other tasks to link</p>';
            return;
        }

        // Render grouped by category
        Object.values(tasksByCategory).forEach(({ category, tasks }) => {
            // Category header
            const header = document.createElement('div');
            header.style.cssText = `
                font-size: 0.75rem; font-weight: 600;
                color: var(--text-tertiary);
                padding: 8px 0 4px;
                border-bottom: 1px solid var(--border-light);
                margin-top: 8px;
            `;
            header.textContent = `${category.icon} ${category.name}`;
            container.appendChild(header);

            // Tasks in category
            tasks.forEach(task => {
                const pd = Utils.calculateTaskProgressWithLinks(task, new Set());
                const progress = Utils.calculateProgress(pd.completed, pd.total);

                const label = document.createElement('label');
                label.className = 'linked-task-option';
                label.innerHTML = `
                    <input type="checkbox" value="${task.id}">
                    <span class="task-info">
                        ${task.title}
                        ${pd.total > 0 ? `<small style="color:var(--text-tertiary)"> (${progress}%)</small>` : ''}
                    </span>
                `;
                label.querySelector('input').addEventListener('change', () => {
                    this.updateProgressFromForm();
                });
                container.appendChild(label);
            });
        });
    },

    /* ─────────────────────────────────
       LINKS MANAGEMENT IN TASK FORM
       Add, render, remove links
       ───────────────────────────────── */

    /** Render current tempLinks in the task form */
    renderLinksInForm() {
        const container = document.getElementById('linksList');
        const countEl = document.getElementById('linkCount');
        const addBtn = document.getElementById('addLinkBtn');

        countEl.textContent = this.tempLinks.length;
        addBtn.style.opacity = this.tempLinks.length >= 10 ? '0.5' : '1';

        if (this.tempLinks.length === 0) {
            container.innerHTML = '';
            return;
        }

        container.innerHTML = this.tempLinks.map((link, index) => {
            const detected = Utils.detectLinkType(link.url);
            return `
                <div class="link-item" data-link-index="${index}">
                    <span class="link-icon">${detected.icon}</span>
                    <div class="link-info">
                        <div class="link-label">${link.label}</div>
                        <div class="link-url">${link.url}</div>
                    </div>
                    <div class="link-actions">
                        <button type="button" class="link-open" data-url="${link.url}" title="Open link">↗</button>
                        <button type="button" class="link-delete" data-index="${index}" title="Remove">🗑️</button>
                    </div>
                </div>
            `;
        }).join('');

        // Open link buttons
        container.querySelectorAll('.link-open').forEach(btn => {
            btn.addEventListener('click', () => {
                window.open(btn.getAttribute('data-url'), '_blank', 'noopener,noreferrer');
            });
        });

        // Remove link buttons
        container.querySelectorAll('.link-delete').forEach(btn => {
            btn.addEventListener('click', () => {
                const index = parseInt(btn.getAttribute('data-index'));
                this.tempLinks.splice(index, 1);
                this.renderLinksInForm();
            });
        });
    },

    /** Save a new link from the add link modal */
    saveLink() {
        const label = document.getElementById('linkLabel').value.trim();
        const url = document.getElementById('linkUrl').value.trim();

        if (!label || !url) return;

        // Validate URL format
        try { new URL(url); } catch {
            Utils.showToast('Please enter a valid URL (include https://)');
            return;
        }

        const detected = Utils.detectLinkType(url);

        this.tempLinks.push({
            id: Utils.generateId('link'),
            label,
            url,
            type: detected.type,
            addedAt: new Date().toISOString()
        });

        this.renderLinksInForm();
        App.closeModal('addLinkModal');
        document.getElementById('addLinkForm').reset();
        Utils.showToast(`🔗 "${label}" added`);
    },

    /* ─────────────────────────────────
       SUBTASK INPUT
       Add editable subtask rows to form
       ───────────────────────────────── */
    addSubtaskInput(subtask = null) {
        const container = document.getElementById('subtasksList');
        const item = document.createElement('div');
        item.className = 'subtask-item';
        item.setAttribute('data-subtask-id', subtask?.id || Utils.generateId('sub'));

        item.innerHTML = `
            <input type="checkbox" ${subtask?.completed ? 'checked' : ''}>
            <input type="text" class="subtask-text"
                   value="${subtask?.title || ''}"
                   placeholder="Subtask description">
            <button type="button" class="btn-delete-subtask">×</button>
        `;

        item.querySelector('input[type="checkbox"]').addEventListener('change', () => {
            this.updateProgressFromForm();
        });
        item.querySelector('.btn-delete-subtask').addEventListener('click', () => {
            item.remove();
            this.updateProgressFromForm();
        });

        container.appendChild(item);
        if (!subtask) item.querySelector('input[type="text"]').focus();
        this.updateProgressFromForm();
    },

    /* ─────────────────────────────────
       PROGRESS CALCULATION IN FORM
       Updates progress bar in real time
       ───────────────────────────────── */
    updateProgressFromForm() {
        const subtaskItems = document.querySelectorAll('#subtasksList .subtask-item');
        let ownCompleted = 0;
        const ownTotal = subtaskItems.length;

        subtaskItems.forEach(item => {
            const checked = item.querySelector('input[type="checkbox"]').checked;
            if (checked) ownCompleted++;
            // Update strikethrough on subtask text
            const textEl = item.querySelector('.subtask-text');
            if (textEl) {
                if (checked) textEl.classList.add('completed');
                else textEl.classList.remove('completed');
            }
        });

        // Count progress from currently checked linked tasks
        let linkedCompleted = 0, linkedTotal = 0;
        document.querySelectorAll('#linkedTasksSelect input:checked').forEach(cb => {
            const linked = AppState.tasks.find(t => t.id === cb.value);
            if (linked) {
                const pd = Utils.calculateTaskProgressWithLinks(linked, new Set());
                linkedCompleted += pd.completed;
                linkedTotal += pd.total;
            }
        });

        const totalCompleted = ownCompleted + linkedCompleted;
        const totalItems = ownTotal + linkedTotal;
        const progress = Utils.calculateProgress(totalCompleted, totalItems);

        // Update progress bar
        document.getElementById('taskProgressFill').style.width = `${progress}%`;
        document.getElementById('taskProgressText').textContent = `${progress}%`;

        // Update hint text
        const hint = document.getElementById('progressHint');
        if (linkedTotal > 0) {
            hint.textContent = `${ownCompleted}/${ownTotal} own subtasks + ${linkedCompleted}/${linkedTotal} from linked tasks`;
        } else if (ownTotal > 0) {
            hint.textContent = `${ownCompleted}/${ownTotal} subtasks completed`;
        } else {
            hint.textContent = 'Add subtasks to track progress';
        }
    },

    /* ─────────────────────────────────
       SAVE TASK
       Create new or update existing task
       ───────────────────────────────── */
    saveTask() {
        const id = document.getElementById('taskId').value;
        const categoryId = document.getElementById('taskCategoryId').value;
        const title = document.getElementById('taskTitle').value.trim();
        const description = document.getElementById('taskDescription').value.trim();
        const status = document.getElementById('taskStatus').value;
        const estimatedTime = document.getElementById('taskDuration').value.trim();
        const notifyBefore = parseFloat(document.getElementById('taskNotifyBefore').value) ||
            AppState.settings.defaultNotifyBefore;

        if (!title) { Utils.showToast('Please enter a task title'); return; }

        // Build due date from separate date and time inputs
        const dateStr = document.getElementById('taskDueDate').value;
        const timeStr = document.getElementById('taskDueTime').value;
        const dueDate = dateStr ? Utils.combineDateTimeToISO(dateStr, timeStr) : null;

        // Collect selected linked task IDs
        const linkedTaskIds = [];
        document.querySelectorAll('#linkedTasksSelect input:checked').forEach(cb => {
            linkedTaskIds.push(cb.value);
        });

        // Collect subtasks
        const subtasks = [];
        document.querySelectorAll('#subtasksList .subtask-item').forEach(item => {
            const text = item.querySelector('.subtask-text').value.trim();
            if (text) {
                subtasks.push({
                    id: item.getAttribute('data-subtask-id'),
                    title: text,
                    completed: item.querySelector('input[type="checkbox"]').checked,
                    note: '',
                    timestamp: new Date().toISOString()
                });
            }
        });

        if (id) {
            // ── Update existing task ──
            const idx = AppState.tasks.findIndex(t => t.id === id);
            if (idx !== -1) {
                const oldTask = AppState.tasks[idx];

                // If due date changed, reset notification flag
                const dueDateChanged = oldTask.dueDate !== dueDate;

                AppState.tasks[idx] = {
                    ...oldTask,
                    title, description, status, estimatedTime,
                    dueDate, notifyBefore,
                    notified: dueDateChanged ? false : oldTask.notified,
                    linkedTaskIds,
                    links: this.tempLinks,
                    subtasks,
                    updatedAt: new Date().toISOString(),
                    // Set completedAt when status changes to completed
                    completedAt: status === 'completed'
                        ? (oldTask.completedAt || new Date().toISOString())
                        : null
                };

                // If due date changed, reset notification
                if (dueDateChanged) {
                    Notifications.resetTaskNotification(id);
                }

                Utils.showToast('Task updated!');
            }
        } else {
            // ── Create new task ──
            const newTask = {
                id: Utils.generateId('task'),
                categoryId, title, description, status, estimatedTime,
                dueDate, notifyBefore,
                notified: false,
                completedAt: status === 'completed' ? new Date().toISOString() : null,
                archivedAt: null,
                linkedTaskIds,
                links: this.tempLinks,
                subtasks,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };
            AppState.tasks.push(newTask);
            Utils.showToast('Task created!');
        }

        App.saveAllData();
        this.renderKanbanBoard(categoryId);
        Dashboard.refreshCard(categoryId);
        App.updateQuickStats();
        Notifications.checkAllTasks();
        Archive.updateArchiveCount();
        App.closeModal('taskDetailModal');
    },

    /* ─────────────────────────────────
       DELETE TASK
       Remove task and clean up references
       ───────────────────────────────── */
    deleteTask() {
        const id = document.getElementById('taskId').value;
        if (!id) return;

        if (!confirm('Delete this task? This cannot be undone.')) return;

        // Remove from other tasks' linkedTaskIds
        AppState.tasks.forEach(t => {
            if (t.linkedTaskIds) {
                t.linkedTaskIds = t.linkedTaskIds.filter(lid => lid !== id);
            }
        });

        // Remove notifications for this task
        AppState.notifications = AppState.notifications.filter(n => n.taskId !== id);

        // Remove the task
        AppState.tasks = AppState.tasks.filter(t => t.id !== id);

        App.saveAllData();
        this.renderKanbanBoard(this.currentCategoryId);
        Dashboard.refreshCard(this.currentCategoryId);
        App.updateQuickStats();
        Notifications.updateBadge();
        Archive.updateArchiveCount();
        App.closeModal('taskDetailModal');
        Utils.showToast('Task deleted!');
    }
};