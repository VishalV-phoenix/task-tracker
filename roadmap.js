/**
 * =============================================
 * ROADMAP.JS - Long Term Goal Roadmap v3.0
 *
 * Handles:
 * - Roadmap visualization (expandable)
 * - Checkpoint management (CRUD)
 * - Progress tracking toward final goal
 * - Task-to-checkpoint linking (all kanban tasks)
 * - Uses calculateTaskProgressWithLinks
 *   for accurate progress including linked tasks
 * =============================================
 */

const Roadmap = {
    isExpanded: false,

    /* ─────────────────────────────────
       INITIALIZATION
       ───────────────────────────────── */
    init() {
        this.setupEventListeners();
        this.updateRoadmapPreview();
    },

    /** Attach roadmap event listeners */
    setupEventListeners() {
        // Toggle expansion on preview click
        document.getElementById('roadmapPreview').addEventListener('click', () => {
            this.toggleRoadmap();
        });

        // Expand button (separate from card click to avoid double fire)
        document.getElementById('expandRoadmapBtn').addEventListener('click', (e) => {
            e.stopPropagation();
            this.toggleRoadmap();
        });

        // Checkpoint form submit
        document.getElementById('checkpointForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.saveCheckpoint();
        });

        // Close checkpoint modal
        document.getElementById('closeCheckpointModal').addEventListener('click', () => {
            App.closeModal('checkpointModal');
        });

        // Delete checkpoint
        document.getElementById('deleteCheckpointBtn').addEventListener('click', () => {
            this.deleteCheckpoint();
        });
    },

    /* ─────────────────────────────────
       TOGGLE EXPAND / COLLAPSE
       Animates roadmap open and closed
       ───────────────────────────────── */
    toggleRoadmap() {
        this.isExpanded = !this.isExpanded;
        const preview = document.getElementById('roadmapPreview');
        const expanded = document.getElementById('roadmapExpanded');

        // Toggle arrow rotation via CSS class
        preview.classList.toggle('expanded', this.isExpanded);

        if (this.isExpanded) {
            this.renderExpandedRoadmap();
            expanded.classList.add('active');
        } else {
            expanded.classList.remove('active');
        }
    },

    /* ─────────────────────────────────
       UPDATE PREVIEW CARD
       Shows progress bar + goal name
       ───────────────────────────────── */
    updateRoadmapPreview() {
        // Update final goal text
        document.getElementById('finalGoalText').textContent = AppState.roadmap.finalGoal;

        // Calculate checkpoint completion progress
        const checkpoints = AppState.roadmap.checkpoints;
        const completedCPs = checkpoints.filter(cp => cp.completed).length;
        const progress = Utils.calculateProgress(completedCPs, checkpoints.length);

        document.getElementById('roadmapProgressFill').style.width = `${progress}%`;
        document.getElementById('roadmapProgressText').textContent = `${progress}%`;
    },

    /* ─────────────────────────────────
       RENDER EXPANDED ROADMAP
       Full visual path with all checkpoints
       ───────────────────────────────── */
    renderExpandedRoadmap() {
        const container = document.getElementById('roadmapExpanded');

        // Sort checkpoints by order field
        const checkpoints = [...AppState.roadmap.checkpoints]
            .sort((a, b) => a.order - b.order);

        container.innerHTML = `
            <div class="roadmap-path">
                <div class="roadmap-line"></div>
                ${checkpoints.map((cp, i) =>
                    this.createCheckpointElement(cp, i, checkpoints)
                ).join('')}
                ${this.createFinalGoalElement()}
            </div>
            <button class="add-checkpoint-btn" id="addCheckpointBtn">
                <span>+</span> Add Checkpoint
            </button>
        `;

        // Add checkpoint button handler
        document.getElementById('addCheckpointBtn').addEventListener('click', () => {
            this.openCheckpointModal();
        });

        // Attach click handlers to each checkpoint
        container.querySelectorAll('.checkpoint:not(.final-goal)').forEach(cpEl => {
            cpEl.addEventListener('click', () => {
                const cpId = cpEl.getAttribute('data-checkpoint-id');
                this.openCheckpointModal(cpId);
            });
        });
    },

    /* ─────────────────────────────────
       CREATE CHECKPOINT ELEMENT
       Single step on the roadmap path
       ───────────────────────────────── */
    createCheckpointElement(checkpoint, index, allCheckpoints) {
        // Calculate progress from linked tasks
        // Uses full progress including linked task subtasks
        const linkedTasks = AppState.tasks.filter(t =>
            checkpoint.linkedTasks &&
            checkpoint.linkedTasks.includes(t.id) &&
            !t.archivedAt
        );

        let progress = 0;
        if (linkedTasks.length > 0) {
            let totalSub = 0, completedSub = 0;
            linkedTasks.forEach(task => {
                const pd = Utils.calculateTaskProgressWithLinks(task);
                totalSub += pd.total;
                completedSub += pd.completed;
            });
            progress = Utils.calculateProgress(completedSub, totalSub);
        }

        // Determine if this is the current active checkpoint
        // Current = first incomplete checkpoint after all completed ones
        const isCurrent = !checkpoint.completed &&
            (index === 0 || allCheckpoints[index - 1]?.completed);

        return `
            <div class="checkpoint
                ${checkpoint.completed ? 'completed' : ''}
                ${isCurrent ? 'current' : ''}"
                data-checkpoint-id="${checkpoint.id}">

                <div class="checkpoint-marker">
                    ${checkpoint.completed ? '✓' : (index + 1)}
                </div>

                <div class="checkpoint-content">
                    <h4 class="checkpoint-title">${checkpoint.title}</h4>

                    ${checkpoint.description
                        ? `<p class="checkpoint-description">${checkpoint.description}</p>`
                        : ''
                    }

                    <div class="checkpoint-meta">
                        <span class="checkpoint-tasks">
                            📋 ${linkedTasks.length} task${linkedTasks.length !== 1 ? 's' : ''} linked
                        </span>
                        <span>${progress > 0 ? `${progress}% complete` : 'No subtasks yet'}</span>
                    </div>
                </div>
            </div>
        `;
    },

    /** Create the final goal element at the top of the path */
    createFinalGoalElement() {
        return `
            <div class="checkpoint final-goal">
                <div class="checkpoint-marker">🎯</div>
                <div class="checkpoint-content">
                    <h4 class="checkpoint-title">${AppState.roadmap.finalGoal}</h4>
                    <p class="checkpoint-description">Your ultimate goal!</p>
                </div>
            </div>
        `;
    },

    /* ─────────────────────────────────
       CHECKPOINT MODAL (Add/Edit)
       ───────────────────────────────── */
    openCheckpointModal(checkpointId = null) {
        const form = document.getElementById('checkpointForm');
        const title = document.getElementById('checkpointModalTitle');
        const deleteBtn = document.getElementById('deleteCheckpointBtn');

        form.reset();

        // Populate linked tasks checkboxes for all kanban categories
        this.populateLinkedTasksCheckboxes();

        if (checkpointId) {
            // ── Edit mode ──
            const cp = AppState.roadmap.checkpoints.find(c => c.id === checkpointId);
            if (!cp) return;

            title.textContent = 'Edit Checkpoint';
            document.getElementById('checkpointId').value = cp.id;
            document.getElementById('checkpointTitle').value = cp.title;
            document.getElementById('checkpointDescription').value = cp.description || '';
            document.getElementById('checkpointNotes').value = cp.notes || '';

            // Check currently linked tasks
            (cp.linkedTasks || []).forEach(taskId => {
                const cb = document.querySelector(`#checkpointLinkedTasks input[value="${taskId}"]`);
                if (cb) cb.checked = true;
            });

            deleteBtn.style.display = 'block';
        } else {
            // ── Add mode ──
            title.textContent = 'Add Checkpoint';
            document.getElementById('checkpointId').value = '';
            deleteBtn.style.display = 'none';
        }

        App.openModal('checkpointModal');
    },

    /**
     * Populate linked tasks checkboxes
     * Shows ALL kanban tasks grouped by category
     */
    populateLinkedTasksCheckboxes() {
        const container = document.getElementById('checkpointLinkedTasks');
        container.innerHTML = '';

        // Get all kanban categories and their active tasks
        const kanbanCats = AppState.categories.filter(c => c.type !== 'notes');
        const linkableTasks = AppState.tasks.filter(t =>
            kanbanCats.some(c => c.id === t.categoryId) && !t.archivedAt
        );

        if (linkableTasks.length === 0) {
            container.innerHTML = '<p class="empty-state-text">No tasks available to link</p>';
            return;
        }

        // Group by category
        const byCategory = {};
        linkableTasks.forEach(task => {
            const cat = AppState.categories.find(c => c.id === task.categoryId);
            if (!cat) return;
            if (!byCategory[task.categoryId]) {
                byCategory[task.categoryId] = { category: cat, tasks: [] };
            }
            byCategory[task.categoryId].tasks.push(task);
        });

        // Render grouped checkboxes
        Object.values(byCategory).forEach(({ category, tasks }) => {
            // Category header
            const header = document.createElement('div');
            header.style.cssText = `
                font-size: 0.75rem; font-weight: 600;
                color: var(--text-tertiary);
                padding: 8px 0 4px;
                margin-top: 8px;
            `;
            header.textContent = `${category.icon} ${category.name}`;
            container.appendChild(header);

            // Task checkboxes
            tasks.forEach(task => {
                const label = document.createElement('label');
                label.className = 'linked-task-item';
                label.innerHTML = `
                    <input type="checkbox" value="${task.id}">
                    <span>${task.title}</span>
                `;
                container.appendChild(label);
            });
        });
    },

    /* ─────────────────────────────────
       SAVE CHECKPOINT
       Create new or update existing
       ───────────────────────────────── */
    saveCheckpoint() {
        const id = document.getElementById('checkpointId').value;
        const title = document.getElementById('checkpointTitle').value.trim();
        const description = document.getElementById('checkpointDescription').value.trim();
        const notes = document.getElementById('checkpointNotes').value.trim();

        if (!title) { Utils.showToast('Please enter a title'); return; }

        // Collect selected linked task IDs
        const linkedTasks = [];
        document.querySelectorAll('#checkpointLinkedTasks input:checked').forEach(cb => {
            linkedTasks.push(cb.value);
        });

        if (id) {
            // ── Update existing ──
            const idx = AppState.roadmap.checkpoints.findIndex(cp => cp.id === id);
            if (idx !== -1) {
                AppState.roadmap.checkpoints[idx] = {
                    ...AppState.roadmap.checkpoints[idx],
                    title, description, notes, linkedTasks
                };
                Utils.showToast('Checkpoint updated!');
            }
        } else {
            // ── Create new ──
            AppState.roadmap.checkpoints.push({
                id: Utils.generateId('cp'),
                title, description, notes, linkedTasks,
                order: AppState.roadmap.checkpoints.length,
                completed: false
            });
            Utils.showToast('Checkpoint added!');
        }

        App.saveAllData();
        this.updateRoadmapPreview();

        // Re-render if currently expanded
        if (this.isExpanded) this.renderExpandedRoadmap();
        App.closeModal('checkpointModal');
    },

    /* ─────────────────────────────────
       DELETE CHECKPOINT
       Remove and reorder remaining
       ───────────────────────────────── */
    deleteCheckpoint() {
        const id = document.getElementById('checkpointId').value;
        if (!id) return;

        if (!confirm('Delete this checkpoint?')) return;

        // Remove checkpoint
        AppState.roadmap.checkpoints = AppState.roadmap.checkpoints.filter(cp => cp.id !== id);

        // Re-number order to keep sequence clean
        AppState.roadmap.checkpoints.forEach((cp, i) => { cp.order = i; });

        App.saveAllData();
        this.updateRoadmapPreview();
        if (this.isExpanded) this.renderExpandedRoadmap();
        App.closeModal('checkpointModal');
        Utils.showToast('Checkpoint deleted!');
    },

    /* ─────────────────────────────────
       TOGGLE CHECKPOINT COMPLETE
       Mark checkpoint as done/undone
       ───────────────────────────────── */
    toggleCheckpoint(checkpointId) {
        const cp = AppState.roadmap.checkpoints.find(c => c.id === checkpointId);
        if (cp) {
            cp.completed = !cp.completed;
            App.saveAllData();
            this.updateRoadmapPreview();
            if (this.isExpanded) this.renderExpandedRoadmap();
        }
    }
};