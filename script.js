"use strict";

/**
 * Student Task Manager - Client-side task management logic.
 * Handles task creation, validation, filtering, completion toggling,
 * deletion, summary counters, and localStorage persistence.
 */

(() => {
  const STORAGE_KEY = "studentTaskManager.tasks";
  const VALID_PRIORITIES = new Set(["low", "medium", "high"]);
  const VALID_FILTERS = new Set(["all", "pending", "completed"]);
  const PRIORITY_LABELS = {
    low: "Low",
    medium: "Medium",
    high: "High",
  };

  const MONTHS_SHORT = {
    jan: 1,
    feb: 2,
    mar: 3,
    apr: 4,
    may: 5,
    jun: 6,
    jul: 7,
    aug: 8,
    sep: 9,
    oct: 10,
    nov: 11,
    dec: 12,
  };

  // DOM References
  const addTaskForm = document.getElementById("add-task-form");
  const titleInput = document.getElementById("task-title");
  const subjectInput = document.getElementById("task-subject");
  const dueDateInput = document.getElementById("task-due-date");
  const prioritySelect = document.getElementById("task-priority");

  const totalCountEl = document.getElementById("total-tasks-count");
  const pendingCountEl = document.getElementById("pending-tasks-count");
  const completedCountEl = document.getElementById("completed-tasks-count");

  const filterContainer = document.getElementById("task-filters");
  const filterButtons = filterContainer
    ? Array.from(filterContainer.querySelectorAll(".filter-btn"))
    : [];

  const taskListEl = document.getElementById("task-list");
  const emptyStateEl = document.getElementById("empty-state");
  const emptyStateTitleEl = emptyStateEl
    ? emptyStateEl.querySelector(".empty-state-title")
    : null;
  const emptyStateTextEl = emptyStateEl
    ? emptyStateEl.querySelector(".empty-state-text")
    : null;

  // Application State
  let tasks = [];
  let currentFilter = "all";
  let idCounter = 0;

  /**
   * Parses a YYYY-MM-DD string into a valid local Date object, or null if invalid.
   * @param {string} dateStr
   * @returns {Date|null}
   */
  function parseIsoDate(dateStr) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr).trim());
    if (!match) {
      return null;
    }

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);

    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null;
    }

    return date;
  }

  /**
   * Formats a YYYY-MM-DD string to a readable display date (e.g., "Dec 24, 2026").
   * @param {string} dateStr
   * @returns {string}
   */
  function formatDueDate(dateStr) {
    const date = parseIsoDate(dateStr);
    if (!date) {
      return dateStr || "No due date";
    }

    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(date);
  }

  /**
   * Converts a display date like "Due: Dec 24, 2026" to "2026-12-24".
   * @param {string} displayText
   * @returns {string}
   */
  function parseSampleDueDate(displayText) {
    const cleaned = String(displayText).replace(/^Due:\s*/i, "").trim();
    const match = /^([A-Za-z]{3})\s+(\d{1,2}),\s*(\d{4})$/.exec(cleaned);
    if (!match) {
      return cleaned;
    }

    const monthNum = MONTHS_SHORT[match[1].toLowerCase()];
    if (!monthNum) {
      return cleaned;
    }

    const day = String(Number(match[2])).padStart(2, "0");
    const month = String(monthNum).padStart(2, "0");
    return `${match[3]}-${month}-${day}`;
  }

  /**
   * Generates a unique string ID for a newly created task.
   * @returns {string}
   */
  function generateTaskId() {
    idCounter += 1;
    const existingIds = new Set(tasks.map((task) => String(task.id)));
    let candidate = `${Date.now()}-${idCounter}`;
    while (existingIds.has(candidate)) {
      idCounter += 1;
      candidate = `${Date.now()}-${idCounter}`;
    }
    return candidate;
  }

  /**
   * Normalizes and validates a raw task object loaded from storage.
   * @param {unknown} item
   * @returns {object|null}
   */
  function normalizeTask(item) {
    if (!item || typeof item !== "object") {
      return null;
    }

    const title = typeof item.title === "string" ? item.title.trim() : "";
    const subject = typeof item.subject === "string" ? item.subject.trim() : "";
    const dueDate = typeof item.dueDate === "string" ? item.dueDate.trim() : "";
    const priority = VALID_PRIORITIES.has(item.priority) ? item.priority : "medium";

    if (!title || !subject || !dueDate) {
      return null;
    }

    const id =
      item.id !== undefined && item.id !== null && String(item.id).trim() !== ""
        ? String(item.id)
        : generateTaskId();

    return {
      id,
      title,
      subject,
      dueDate,
      priority,
      completed: Boolean(item.completed),
    };
  }

  /**
   * Extracts initial sample tasks from Vishu's static HTML markup on first visit.
   * @returns {Array<object>}
   */
  function extractInitialTasksFromDOM() {
    if (!taskListEl) {
      return [];
    }

    const items = Array.from(taskListEl.querySelectorAll(".task-item"));
    return items
      .map((li, index) => {
        const rawId = li.id.replace(/^task-item-/, "").trim() || String(index + 1);
        const title = li.querySelector(".task-title")?.textContent?.trim() || "";
        const subject = li.querySelector(".meta-subject")?.textContent?.trim() || "";
        const dateText = li.querySelector(".meta-date")?.textContent?.trim() || "";
        const priorityAttr = li.getAttribute("data-priority") || "medium";
        const statusAttr = li.getAttribute("data-status") || "pending";

        return normalizeTask({
          id: rawId,
          title,
          subject,
          dueDate: parseSampleDueDate(dateText),
          priority: priorityAttr.toLowerCase(),
          completed:
            statusAttr === "completed" ||
            li.classList.contains("task-item--completed"),
        });
      })
      .filter(Boolean);
  }

  /**
   * Saves the current task list to localStorage.
   */
  function saveTasks() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch (error) {
      console.error("Failed to save tasks to localStorage:", error);
    }
  }

  /**
   * Loads tasks from localStorage, or seeds from initial DOM tasks on first load.
   */
  function loadTasks() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        tasks = extractInitialTasksFromDOM();
        saveTasks();
        return;
      }

      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        tasks = parsed.map(normalizeTask).filter(Boolean);
      } else {
        tasks = [];
      }
    } catch (error) {
      console.error("Failed to load tasks from localStorage:", error);
      tasks = [];
    }
  }

  /**
   * Creates an SVG element with the specified icon path markup.
   * @param {"check"|"trash"} iconType
   * @returns {SVGSVGElement}
   */
  function createActionIcon(iconType) {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    if (iconType === "check") {
      svg.setAttribute("stroke-width", "2.2");
      const polyline = document.createElementNS(svgNS, "polyline");
      polyline.setAttribute("points", "20 6 9 17 4 12");
      svg.appendChild(polyline);
      return svg;
    }

    svg.setAttribute("stroke-width", "2");
    const polyline = document.createElementNS(svgNS, "polyline");
    polyline.setAttribute("points", "3 6 5 6 21 6");
    svg.appendChild(polyline);

    const paths = [
      "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6",
      "M10 11v6",
      "M14 11v6",
      "M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2",
    ];
    for (const d of paths) {
      const path = document.createElementNS(svgNS, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    }

    return svg;
  }

  /**
   * Builds a task list item element matching Vishu's HTML structure and CSS classes.
   * @param {object} task
   * @returns {HTMLLIElement}
   */
  function createTaskElement(task) {
    const status = task.completed ? "completed" : "pending";

    const li = document.createElement("li");
    li.id = `task-item-${task.id}`;
    li.className = task.completed ? "task-item task-item--completed" : "task-item";
    li.dataset.taskId = String(task.id);
    li.dataset.status = status;
    li.dataset.priority = task.priority;

    // Main content section
    const taskMain = document.createElement("div");
    taskMain.className = "task-main";

    const taskTop = document.createElement("div");
    taskTop.className = "task-top";

    const titleEl = document.createElement("h3");
    titleEl.className = "task-title";
    titleEl.textContent = task.title;

    const priorityBadge = document.createElement("span");
    priorityBadge.className = `badge badge-priority badge-priority--${task.priority}`;
    priorityBadge.textContent = PRIORITY_LABELS[task.priority] || "Medium";

    taskTop.append(titleEl, priorityBadge);

    const taskMeta = document.createElement("div");
    taskMeta.className = "task-meta";

    const subjectEl = document.createElement("span");
    subjectEl.className = "meta-item meta-subject";
    subjectEl.textContent = task.subject;

    const divider1 = document.createElement("span");
    divider1.className = "meta-divider";
    divider1.setAttribute("aria-hidden", "true");
    divider1.textContent = "\u2022";

    const dateEl = document.createElement("span");
    dateEl.className = "meta-item meta-date";
    dateEl.textContent = `Due: ${formatDueDate(task.dueDate)}`;

    const divider2 = document.createElement("span");
    divider2.className = "meta-divider";
    divider2.setAttribute("aria-hidden", "true");
    divider2.textContent = "\u2022";

    const statusPill = document.createElement("span");
    statusPill.className = `status-pill status-pill--${status}`;
    statusPill.textContent = task.completed ? "Completed" : "Pending";

    taskMeta.append(subjectEl, divider1, dateEl, divider2, statusPill);
    taskMain.append(taskTop, taskMeta);

    // Action buttons section
    const taskActions = document.createElement("div");
    taskActions.className = "task-actions";

    const completeBtn = document.createElement("button");
    completeBtn.type = "button";
    completeBtn.id = `complete-btn-${task.id}`;
    completeBtn.className = task.completed
      ? "btn btn-action btn-complete task-complete-btn is-completed"
      : "btn btn-action btn-complete task-complete-btn";
    completeBtn.setAttribute(
      "aria-label",
      task.completed
        ? `Mark ${task.title} as pending`
        : `Mark ${task.title} as completed`
    );

    const completeLabel = document.createElement("span");
    completeLabel.textContent = task.completed ? "Completed" : "Complete";
    completeBtn.append(createActionIcon("check"), completeLabel);

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.id = `delete-btn-${task.id}`;
    deleteBtn.className = "btn btn-action btn-delete task-delete-btn";
    deleteBtn.setAttribute("aria-label", `Delete ${task.title}`);

    const deleteLabel = document.createElement("span");
    deleteLabel.textContent = "Delete";
    deleteBtn.append(createActionIcon("trash"), deleteLabel);

    taskActions.append(completeBtn, deleteBtn);
    li.append(taskMain, taskActions);

    return li;
  }

  /**
   * Returns tasks matching the active filter.
   * @returns {Array<object>}
   */
  function getFilteredTasks() {
    if (currentFilter === "pending") {
      return tasks.filter((task) => !task.completed);
    }
    if (currentFilter === "completed") {
      return tasks.filter((task) => task.completed);
    }
    return tasks;
  }

  /**
   * Updates the summary counter cards based on all tasks.
   */
  function updateSummaryCounters() {
    const total = tasks.length;
    const completed = tasks.filter((task) => task.completed).length;
    const pending = total - completed;

    if (totalCountEl) {
      totalCountEl.textContent = String(total);
    }
    if (pendingCountEl) {
      pendingCountEl.textContent = String(pending);
    }
    if (completedCountEl) {
      completedCountEl.textContent = String(completed);
    }
  }

  /**
   * Updates the empty state visibility and contextual message.
   * @param {number} visibleTaskCount
   */
  function updateEmptyState(visibleTaskCount) {
    if (!emptyStateEl) {
      return;
    }

    if (visibleTaskCount > 0) {
      emptyStateEl.hidden = true;
      return;
    }

    emptyStateEl.hidden = false;

    if (!emptyStateTitleEl || !emptyStateTextEl) {
      return;
    }

    if (tasks.length === 0) {
      emptyStateTitleEl.textContent = "No tasks available";
      emptyStateTextEl.textContent =
        "Add a new task using the form to start tracking your coursework.";
      return;
    }

    if (currentFilter === "pending") {
      emptyStateTitleEl.textContent = "No pending tasks";
      emptyStateTextEl.textContent =
        "All tasks are currently completed. Add a new task or switch the active filter.";
      return;
    }

    if (currentFilter === "completed") {
      emptyStateTitleEl.textContent = "No completed tasks";
      emptyStateTextEl.textContent =
        "Mark a pending task as completed to view it here.";
      return;
    }

    emptyStateTitleEl.textContent = "No tasks found";
    emptyStateTextEl.textContent =
      "Add a new task using the form or switch the active filter.";
  }

  /**
   * Updates active styling and aria-pressed state on filter buttons.
   */
  function updateFilterButtons() {
    for (const btn of filterButtons) {
      const isActive = btn.dataset.filter === currentFilter;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    }
  }

  /**
   * Renders the task list, empty state, filter buttons, and summary counters.
   */
  function render() {
    const filteredTasks = getFilteredTasks();

    if (taskListEl) {
      taskListEl.innerHTML = "";
      const fragment = document.createDocumentFragment();
      for (const task of filteredTasks) {
        fragment.appendChild(createTaskElement(task));
      }
      taskListEl.appendChild(fragment);
    }

    updateSummaryCounters();
    updateFilterButtons();
    updateEmptyState(filteredTasks.length);
  }

  /**
   * Clears any custom validation message on form controls.
   * @param {HTMLInputElement|HTMLSelectElement} field
   */
  function clearFieldValidity(field) {
    if (field && typeof field.setCustomValidity === "function") {
      field.setCustomValidity("");
    }
  }

  /**
   * Validates the Add Task form inputs and reports any issues to the user.
   * @returns {{title: string, subject: string, dueDate: string, priority: string}|null}
   */
  function validateTaskForm() {
    if (!titleInput || !subjectInput || !dueDateInput || !prioritySelect) {
      return null;
    }

    clearFieldValidity(titleInput);
    clearFieldValidity(subjectInput);
    clearFieldValidity(dueDateInput);
    clearFieldValidity(prioritySelect);

    const title = titleInput.value.trim();
    if (!title) {
      titleInput.setCustomValidity("Please enter a task title.");
      titleInput.reportValidity();
      titleInput.focus();
      return null;
    }

    const subject = subjectInput.value.trim();
    if (!subject) {
      subjectInput.setCustomValidity("Please enter a subject.");
      subjectInput.reportValidity();
      subjectInput.focus();
      return null;
    }

    const dueDate = dueDateInput.value.trim();
    if (!dueDate || !parseIsoDate(dueDate)) {
      dueDateInput.setCustomValidity("Please select a valid due date.");
      dueDateInput.reportValidity();
      dueDateInput.focus();
      return null;
    }

    const priority = prioritySelect.value.trim().toLowerCase();
    if (!VALID_PRIORITIES.has(priority)) {
      prioritySelect.setCustomValidity("Please select a valid priority.");
      prioritySelect.reportValidity();
      prioritySelect.focus();
      return null;
    }

    return { title, subject, dueDate, priority };
  }

  /**
   * Handles Add Task form submission.
   * @param {SubmitEvent} event
   */
  function handleFormSubmit(event) {
    event.preventDefault();

    const validated = validateTaskForm();
    if (!validated) {
      return;
    }

    const newTask = {
      id: generateTaskId(),
      title: validated.title,
      subject: validated.subject,
      dueDate: validated.dueDate,
      priority: validated.priority,
      completed: false,
    };

    tasks.push(newTask);

    // Ensure newly added pending tasks are visible if the user was viewing Completed.
    if (currentFilter === "completed") {
      currentFilter = "all";
    }

    saveTasks();
    render();

    addTaskForm.reset();
    titleInput?.focus();
  }

  /**
   * Toggles a task's completion status by ID.
   * @param {string} taskId
   */
  function toggleTaskStatus(taskId) {
    const task = tasks.find((item) => String(item.id) === String(taskId));
    if (!task) {
      return;
    }

    task.completed = !task.completed;
    saveTasks();
    render();
  }

  /**
   * Deletes a task by ID.
   * @param {string} taskId
   */
  function deleteTask(taskId) {
    const initialLength = tasks.length;
    tasks = tasks.filter((item) => String(item.id) !== String(taskId));
    if (tasks.length === initialLength) {
      return;
    }

    saveTasks();
    render();
  }

  /**
   * Handles clicks on task action buttons via event delegation.
   * @param {MouseEvent} event
   */
  function handleTaskListClick(event) {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const taskItem = target.closest(".task-item");
    if (!taskItem) {
      return;
    }

    const taskId = taskItem.dataset.taskId;
    if (!taskId) {
      return;
    }

    if (target.closest(".task-complete-btn")) {
      toggleTaskStatus(taskId);
      return;
    }

    if (target.closest(".task-delete-btn")) {
      deleteTask(taskId);
    }
  }

  /**
   * Handles clicks on the filter button group.
   * @param {MouseEvent} event
   */
  function handleFilterClick(event) {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const filterBtn = target.closest(".filter-btn");
    if (!filterBtn) {
      return;
    }

    const selectedFilter = filterBtn.dataset.filter;
    if (!selectedFilter || !VALID_FILTERS.has(selectedFilter)) {
      return;
    }

    if (currentFilter === selectedFilter) {
      return;
    }

    currentFilter = selectedFilter;
    render();
  }

  /**
   * Initializes event listeners and renders initial application state.
   */
  function init() {
    loadTasks();
    render();

    if (addTaskForm) {
      addTaskForm.addEventListener("submit", handleFormSubmit);
    }

    for (const field of [titleInput, subjectInput, dueDateInput, prioritySelect]) {
      if (!field) {
        continue;
      }
      field.addEventListener("input", () => clearFieldValidity(field));
      field.addEventListener("change", () => clearFieldValidity(field));
    }

    if (taskListEl) {
      taskListEl.addEventListener("click", handleTaskListClick);
    }

    if (filterContainer) {
      filterContainer.addEventListener("click", handleFilterClick);
    }
  }

  init();
})();
