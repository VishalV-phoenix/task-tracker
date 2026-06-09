/**
 * =============================================
 * DASHBOARD.JS - Dashboard Card Management v3.0
 * 
 * Handles:
 * - Rendering category cards with urgency indicators
 * - Category CRUD (create, read, update, delete)
 * - Simple notes management (checkbox lists)
 * - Category type selection (Kanban vs Notes)
 * - Due date previews on dashboard cards
 * =============================================
 */

const Dashboard = {

    /* ─────────────────────────────────
       INITIALIZATION
       ───────────────────────────────── */
    init() {
        this.renderCards();
        this.setupEventListeners();
        App.updateQuickStats();
    },

    /** Attach all dashboard event listeners */
    setupEventListeners() {
        // Add category
        document.getElementById('addCategoryBtn').addEventListener('click', () => this.openCategoryModal());

        // Category form
        document.getElementById('categoryForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.saveCategory();
        });
        document.getElementById('closeCategoryModal').addEventListener('click', () => App.closeModal('categoryModal'));
        document.getElementById('deleteCategoryBtn').addEventListener('click', () => this.deleteCategory());
        document.getElementById('categoryColor').addEventListener('input', (e) => {
            document.getElementById('colorPreview').style.backgroundColor = e.target.value;
        });

        // Notes modal handlers
        this.setupNotesHandlers();
    },

    /** Setup handlers for simple notes category */
    setupNotesHandlers() {
        document.getElementById('closeNotesModal').addEventListener('click', () => {
            App.closeModal('notesModal');
            this.renderCards();
            App.updateQuickStats();
        });
        document.getElementById('editNotesCategoryBtn').addEventListener('click', () => {
            const cat = AppState.categories.find(c => c.id === AppState.currentCategory);
            if (cat) this.openCategoryModal(cat);
        });
        document.getElementById('addNoteFab').addEventListener('click', () => {
            this.openNoteDetail(null, AppState.currentCategory);
        });
        document.getElementById('noteForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.saveNote();
        });
        document.getElementById('closeNoteDetailModal').addEventListener('click', () => App.closeModal('noteDetailModal'));
        document.getElementById('deleteNoteBtn').addEventListener('click', () => this.deleteNote());
    },

    /* ─────────────────────────────────
       RENDER ALL DASHBOARD CARDS
       ───────────────────────────────── */
    renderCards() {
        const grid = document.getElementById('cardsGrid');
        grid.innerHTML = '';

        [...AppState.categories]
            .sort((a, b) => a.order - b.order)
            .forEach(cat => grid.appendChild(this.createCardElement(cat)));
    },

    /**
     * CREATE A SINGLE DASHBOARD CARD
     * Shows category info, preview tasks, urgency, and progress
     */
    createCardElement(category) {
        const card = document.createElement('div');
        card.className = 'dashboard-card';
        card.setAttribute('data-category-id', category.id);
        card.style.setProperty('--card-color', category.color);

        let previewItems = [];
        let progress = 0, completed = 0, total = 0;
        let urgencyHTML = '';

        if (category.type === 'notes') {
            // ── Notes category: simple checkbox items ──
            const notes = AppState.notes.filter(n => n.categoryId === category.id);
            total = notes.length;
            completed = notes.filter(n => n.completed).length;
            progress = Utils.calculateProgress(completed, total);

            previewItems = notes
                .filter(n => !n.completed)
                .slice(0, 3)
                .map(n => ({ title: n.title, completed: false, dueDate: null }));
        } else {
            // ── Kanban category: full task management ──
            const tasks = AppState.tasks.filter(t => t.categoryId === category.id && !t.archivedAt);
            const pd = this.calculateCategoryProgress(tasks);
            progress = pd.progress;
            completed = pd.completed;
            total = pd.total;

            // Build preview with due date info
            previewItems = tasks
                .filter(t => t.status !== 'completed')
                .slice(0, 3)
                .map(t => ({
                    title: t.title,
                    completed: false,
                    dueDate: t.dueDate
                }));

            // Find most urgent deadline for this category
            const overdueCount = tasks.filter(t =>
                t.dueDate && t.status !== 'completed' && Utils.getUrgency(t.dueDate) === 'overdue'
            ).length;
            const dueSoonCount = tasks.filter(t =>
                t.dueDate && t.status !== 'completed' &&
                ['critical', 'warning'].includes(Utils.getUrgency(t.dueDate))
            ).length;

            if (overdueCount > 0) {
                urgencyHTML = `<div class="card-urgency overdue">🔴 ${overdueCount} overdue</div>`;
            } else if (dueSoonCount > 0) {
                urgencyHTML = `<div class="card-urgency warning">🟡 ${dueSoonCount} due soon</div>`;
            }
        }

        card.innerHTML = `
            <span class="category-type-badge">${category.type === 'notes' ? 'Notes' : 'Kanban'}</span>
            <div class="card-header">
                <div class="card-icon">${category.icon}</div>
                <button class="card-menu" data-action="edit">⋮</button>
            </div>
            <h3 class="card-title">${category.name}</h3>
            ${urgencyHTML}
            <div class="card-preview">
                ${previewItems.length > 0
                    ? previewItems.map(item => {
                        const urgency = item.dueDate ? Utils.getUrgency(item.dueDate) : 'none';
                        const dueTag = (urgency === 'overdue' || urgency === 'critical' || urgency === 'warning')
                            ? `<span class="preview-due ${urgency === 'overdue' ? 'overdue' : 'soon'}">${Utils.getUrgencyIcon(urgency)}</span>`
                            : '';
                        return `<div class="preview-task">
                            <span class="check-icon">○</span>
                            <span>${item.title}</span>
                            ${dueTag}
                        </div>`;
                    }).join('')
                    : '<div class="preview-task"><span class="check-icon">✦</span><span>No items yet</span></div>'
                }
            </div>
            <div class="card-progress">
                <div class="progress-bar">
                    <div class="progress-fill" style="width: ${progress}%"></div>
                </div>
                <span class="progress-text">${progress}% complete</span>
            </div>
            <div class="card-footer">
                <span class="task-count">${completed}/${total} ${category.type === 'notes' ? 'notes' : 'tasks'}</span>
                <button class="btn-quick-add" data-category-id="${category.id}">+</button>
            </div>
        `;

        // ── Card click: open appropriate view ──
        card.addEventListener('click', (e) => {
            if (e.target.classList.contains('card-menu') ||
                e.target.classList.contains('btn-quick-add')) return;

            if (category.type === 'notes') {
                this.openNotesModal(category.id);
            } else {
                Tasks.openTaskBoard(category.id);
            }
        });

        // ── Edit menu ──
        card.querySelector('.card-menu').addEventListener('click', (e) => {
            e.stopPropagation();
            this.openCategoryModal(category);
        });

        // ── Quick add ──
        card.querySelector('.btn-quick-add').addEventListener('click', (e) => {
            e.stopPropagation();
            if (category.type === 'notes') {
                this.openNoteDetail(null, category.id);
            } else {
                Tasks.openTaskDetail(null, category.id);
            }
        });

        return card;
    },

    /** Calculate progress for a kanban category based on subtasks */
    calculateCategoryProgress(tasks) {
        let totalSub = 0, completedSub = 0, completedTasks = 0;

        tasks.forEach(task => {
            if (task.subtasks.length > 0) {
                totalSub += task.subtasks.length;
                completedSub += task.subtasks.filter(s => s.completed).length;
            } else {
                totalSub += 1;
                if (task.status === 'completed') completedSub += 1;
            }
            if (task.status === 'completed') completedTasks++;
        });

        return {
            progress: Utils.calculateProgress(completedSub, totalSub),
            completed: completedTasks,
            total: tasks.length
        };
    },

    /* ─────────────────────────────────
       CATEGORY MODAL (Add/Edit)
       ───────────────────────────────── */
    openCategoryModal(category = null) {
        const title = document.getElementById('categoryModalTitle');
        const deleteBtn = document.getElementById('deleteCategoryBtn');

        if (category) {
            title.textContent = 'Edit Category';
            document.getElementById('categoryId').value = category.id;
            document.getElementById('categoryName').value = category.name;
            document.getElementById('categoryIcon').value = category.icon;
            document.getElementById('categoryColor').value = category.color;
            const radio = document.querySelector(`input[name="categoryType"][value="${category.type || 'kanban'}"]`);
            if (radio) radio.checked = true;
            deleteBtn.style.display = 'block';
        } else {
            title.textContent = 'Add Category';
            document.getElementById('categoryId').value = '';
            document.getElementById('categoryName').value = '';
            document.getElementById('categoryIcon').value = '📁';
            document.getElementById('categoryColor').value = '#4F46E5';
            document.querySelector('input[name="categoryType"][value="kanban"]').checked = true;
            deleteBtn.style.display = 'none';
        }

        document.getElementById('colorPreview').style.backgroundColor =
            document.getElementById('categoryColor').value;
        App.openModal('categoryModal');
    },

    /** Save category (create or update) */
    saveCategory() {
        const id = document.getElementById('categoryId').value;
        const name = document.getElementById('categoryName').value.trim();
        const icon = document.getElementById('categoryIcon').value || '📁';
        const color = document.getElementById('categoryColor').value;
        const type = document.querySelector('input[name="categoryType"]:checked').value;

        if (!name) { Utils.showToast('Please enter a name'); return; }

        if (id) {
            const idx = AppState.categories.findIndex(c => c.id === id);
            if (idx !== -1) {
                const oldType = AppState.categories[idx].type;
                if (oldType !== type) {
                    const hasItems = oldType === 'notes'
                        ? AppState.notes.some(n => n.categoryId === id)
                        : AppState.tasks.some(t => t.categoryId === id);
                    if (hasItems && !confirm('Changing type won\'t convert existing items. Continue?')) return;
                }
                AppState.categories[idx] = { ...AppState.categories[idx], name, icon, color, type };
                Utils.showToast('Category updated!');
            }
        } else {
            AppState.categories.push({
                id: Utils.generateId('cat'), name, icon, color, type,
                order: AppState.categories.length
            });
            Utils.showToast('Category created!');
        }

        App.saveAllData();
        this.renderCards();
        App.closeModal('categoryModal');
    },

    /** Delete category and all its contents */
    deleteCategory() {
        const id = document.getElementById('categoryId').value;
        if (!id) return;

        const cat = AppState.categories.find(c => c.id === id);
        if (!confirm(`Delete "${cat?.name}"? All items will be deleted.`)) return;

        AppState.categories = AppState.categories.filter(c => c.id !== id);
        AppState.tasks = AppState.tasks.filter(t => t.categoryId !== id);
        AppState.notes = AppState.notes.filter(n => n.categoryId !== id);

        // Clean up linked references
        AppState.tasks.forEach(t => {
            if (t.linkedTaskIds) {
                t.linkedTaskIds = t.linkedTaskIds.filter(lid =>
                    AppState.tasks.some(task => task.id === lid)
                );
            }
        });

        App.saveAllData();
        this.renderCards();
        App.updateQuickStats();
        App.closeModal('categoryModal');
        Utils.showToast('Category deleted!');
    },

    /** Refresh a single card without re-rendering everything */
    refreshCard(categoryId) {
        const cat = AppState.categories.find(c => c.id === categoryId);
        if (!cat) return;
        const existing = document.querySelector(`[data-category-id="${categoryId}"]`);
        if (existing) existing.replaceWith(this.createCardElement(cat));
    },

    /* ─────────────────────────────────
       SIMPLE NOTES (Checkbox Category)
       ───────────────────────────────── */

    /** Open notes modal for a notes-type category */
    openNotesModal(categoryId) {
        AppState.currentCategory = categoryId;
        const cat = AppState.categories.find(c => c.id === categoryId);
        if (!cat) return;

        document.getElementById('notesModalTitle').textContent = cat.name;
        this.renderNotesList(categoryId);
        App.openModal('notesModal');
    },

    /** Render the notes list for a category */
    renderNotesList(categoryId) {
        const container = document.getElementById('notesList');
        const notes = AppState.notes.filter(n => n.categoryId === categoryId);
        const cat = AppState.categories.find(c => c.id === categoryId);

        if (notes.length === 0) {
            container.innerHTML = `<div class="notes-empty">
                <div class="notes-empty-icon">📝</div>
                <p>No notes yet. Tap + to add.</p>
            </div>`;
            return;
        }

        // Sort: incomplete first, then newest
        const sorted = [...notes].sort((a, b) => {
            if (a.completed !== b.completed) return a.completed ? 1 : -1;
            return new Date(b.createdAt) - new Date(a.createdAt);
        });

        container.innerHTML = sorted.map(note => `
            <div class="note-item ${note.completed ? 'completed' : ''}"
                 data-note-id="${note.id}"
                 style="--card-color: ${cat.color}">
                <div class="note-checkbox" data-action="toggle">${note.completed ? '✓' : ''}</div>
                <div class="note-content" data-action="edit">
                    <div class="note-title">${note.title}</div>
                    ${note.content ? `<div class="note-description">${note.content}</div>` : ''}
                </div>
            </div>
        `).join('');

        // Attach handlers
        container.querySelectorAll('.note-item').forEach(item => {
            const noteId = item.getAttribute('data-note-id');
            item.querySelector('[data-action="toggle"]').addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleNote(noteId);
            });
            item.querySelector('[data-action="edit"]').addEventListener('click', () => {
                this.openNoteDetail(noteId);
            });
        });
    },

    /** Toggle note completion */
    toggleNote(noteId) {
        const note = AppState.notes.find(n => n.id === noteId);
        if (note) {
            note.completed = !note.completed;
            note.updatedAt = new Date().toISOString();
            App.saveAllData();
            this.renderNotesList(AppState.currentCategory);
            App.updateQuickStats();
        }
    },

    /** Open note detail for add/edit */
    openNoteDetail(noteId, categoryId = null) {
        const deleteBtn = document.getElementById('deleteNoteBtn');
        const title = document.getElementById('noteDetailTitle');
        document.getElementById('noteForm').reset();

        if (noteId) {
            const note = AppState.notes.find(n => n.id === noteId);
            if (!note) return;
            title.textContent = 'Edit Note';
            document.getElementById('noteId').value = note.id;
            document.getElementById('noteCategoryId').value = note.categoryId;
            document.getElementById('noteTitle').value = note.title;
            document.getElementById('noteContent').value = note.content || '';
            deleteBtn.style.display = 'block';
        } else {
            title.textContent = 'Add Note';
            document.getElementById('noteId').value = '';
            document.getElementById('noteCategoryId').value = categoryId || AppState.currentCategory;
            deleteBtn.style.display = 'none';
        }
        App.openModal('noteDetailModal');
    },

    /** Save note (create or update) */
    saveNote() {
        const id = document.getElementById('noteId').value;
        const categoryId = document.getElementById('noteCategoryId').value;
        const title = document.getElementById('noteTitle').value.trim();
        const content = document.getElementById('noteContent').value.trim();

        if (!title) { Utils.showToast('Please enter a title'); return; }

        if (id) {
            const idx = AppState.notes.findIndex(n => n.id === id);
            if (idx !== -1) {
                AppState.notes[idx] = { ...AppState.notes[idx], title, content, updatedAt: new Date().toISOString() };
                Utils.showToast('Note updated!');
            }
        } else {
            AppState.notes.push({
                id: Utils.generateId('note'), categoryId, title, content,
                completed: false,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            });
            Utils.showToast('Note added!');
        }

        App.saveAllData();
        this.renderNotesList(categoryId);
        App.closeModal('noteDetailModal');
        App.updateQuickStats();
    },

    /** Delete a note */
    deleteNote() {
        const id = document.getElementById('noteId').value;
        if (!id) return;
        if (!confirm('Delete this note?')) return;

        const note = AppState.notes.find(n => n.id === id);
        AppState.notes = AppState.notes.filter(n => n.id !== id);
        App.saveAllData();
        this.renderNotesList(note?.categoryId || AppState.currentCategory);
        App.closeModal('noteDetailModal');
        App.updateQuickStats();
        Utils.showToast('Note deleted!');
    }
};