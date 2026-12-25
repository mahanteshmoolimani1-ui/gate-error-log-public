(() => {
  "use strict";

  const STORAGE_KEY = "gate_error_log_v1";
  const EXAM_DATE_STR = "2027-02-13";
  const INTERVALS = [1, 3, 7];

  const SUBJECTS = [
    "Devices",
    "Analog",
    "Communications",
    "Signals",
    "Control",
    "Maths",
    "Aptitude",
  ];

  const REASONS = ["concept", "formula", "calculation", "misread"];

  const REASON_LABELS = {
    concept: "Concept",
    formula: "Formula",
    calculation: "Calculation",
    misread: "Misread",
  };

  let mistakes = loadMistakes();
  let activeTab = "revise";
  let returnTabAfterEdit = "list";
  let pendingDeleteId = null;
  let pendingImportItems = null;
  let toastTimer = null;

  // DOM refs
  const countdownCard = document.getElementById("countdown-card");
  const countdownDays = document.getElementById("countdown-days");
  const countdownLabel = document.getElementById("countdown-label");

  const dueBadge = document.getElementById("due-badge");
  const totalBadge = document.getElementById("total-badge");
  const reviseCountLabel = document.getElementById("revise-count-label");
  const listCountLabel = document.getElementById("list-count-label");

  const tabButtons = document.querySelectorAll(".tab-btn");
  const views = document.querySelectorAll(".view");

  const reviseList = document.getElementById("revise-list");
  const mistakesList = document.getElementById("mistakes-list");

  const filterSubject = document.getElementById("filter-subject");
  const filterReason = document.getElementById("filter-reason");
  const btnClearFilters = document.getElementById("btn-clear-filters");

  const form = document.getElementById("mistake-form");
  const formHeading = document.getElementById("form-heading");
  const formDesc = document.getElementById("form-desc");
  const editingIdInput = document.getElementById("editing-id");
  const fieldSubject = document.getElementById("field-subject");
  const fieldReason = document.getElementById("field-reason");
  const fieldTopic = document.getElementById("field-topic");
  const fieldSource = document.getElementById("field-source");
  const fieldDate = document.getElementById("field-date");
  const fieldMethod = document.getElementById("field-method");
  const btnSubmitForm = document.getElementById("btn-submit-form");
  const btnCancelEdit = document.getElementById("btn-cancel-edit");
  const btnResetForm = document.getElementById("btn-reset-form");

  const summaryStats = document.getElementById("summary-stats");
  const summaryBySubject = document.getElementById("summary-by-subject");
  const summaryByReason = document.getElementById("summary-by-reason");

  const importFileInput = document.getElementById("import-file-input");

  const deleteModal = document.getElementById("delete-modal");
  const deleteModalText = document.getElementById("delete-modal-text");
  const deleteCancelBtn = document.getElementById("delete-cancel");
  const deleteConfirmBtn = document.getElementById("delete-confirm");

  const importModal = document.getElementById("import-modal");
  const importModalText = document.getElementById("import-modal-text");
  const importMergeBtn = document.getElementById("import-merge");
  const importReplaceBtn = document.getElementById("import-replace");
  const importCancelBtn = document.getElementById("import-cancel");

  const toastEl = document.getElementById("toast");

  // Date helpers (always local calendar dates to avoid timezone shifts)
  function getTodayLocal() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function formatDateYMD(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseDateYMD(str) {
    if (typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      return null;
    }
    const [y, m, d] = str.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    if (
      dt.getFullYear() !== y ||
      dt.getMonth() !== m - 1 ||
      dt.getDate() !== d
    ) {
      return null;
    }
    return dt;
  }

  function diffDays(fromDate, toDate) {
    return Math.round((toDate.getTime() - fromDate.getTime()) / 86400000);
  }

  function formatDisplayDate(ymd) {
    const dt = parseDateYMD(ymd);
    if (!dt) return ymd;
    return dt.toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return `m_${window.crypto.randomUUID()}`;
    }
    return `m_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  // Storage
  function sanitizeMistake(raw) {
    if (!raw || typeof raw !== "object") return null;

    const subject = SUBJECTS.includes(raw.subject) ? raw.subject : null;
    const reasonRaw =
      typeof raw.reason === "string" ? raw.reason.trim().toLowerCase() : "";
    const reason = REASONS.includes(reasonRaw) ? reasonRaw : null;
    const topic = typeof raw.topic === "string" ? raw.topic.trim() : "";
    const source = typeof raw.source === "string" ? raw.source.trim() : "";
    const correctMethod =
      typeof raw.correctMethod === "string" ? raw.correctMethod.trim() : "";
    const dateAdded = parseDateYMD(raw.dateAdded) ? raw.dateAdded : null;

    if (!subject || !reason || !topic || !correctMethod || !dateAdded) {
      return null;
    }

    const completedSet = new Set();
    if (Array.isArray(raw.completedIntervals)) {
      for (const n of raw.completedIntervals) {
        const num = Number(n);
        if (INTERVALS.includes(num)) completedSet.add(num);
      }
    }

    return {
      id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : generateId(),
      subject,
      topic,
      source,
      reason,
      correctMethod,
      dateAdded,
      completedIntervals: Array.from(completedSet).sort((a, b) => a - b),
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
      updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
    };
  }

  function loadMistakes() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && Array.isArray(parsed.mistakes)
          ? parsed.mistakes
          : [];
      return list.map(sanitizeMistake).filter(Boolean);
    } catch {
      return [];
    }
  }

  function saveMistakes() {
    try {
      const payload = {
        version: 1,
        updatedAt: new Date().toISOString(),
        mistakes,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      showToast("Could not save to localStorage (storage may be full).", true);
    }
  }

  // Countdown
  function renderCountdown() {
    const today = getTodayLocal();
    const examDate = parseDateYMD(EXAM_DATE_STR);
    const daysLeft = diffDays(today, examDate);

    countdownCard.classList.remove("is-today", "is-past");

    if (daysLeft > 1) {
      countdownDays.textContent = String(daysLeft);
      countdownLabel.textContent = "days left";
    } else if (daysLeft === 1) {
      countdownDays.textContent = "1";
      countdownLabel.textContent = "day left";
    } else if (daysLeft === 0) {
      countdownCard.classList.add("is-today");
      countdownDays.textContent = "Today";
      countdownLabel.textContent = "Exam day!";
    } else {
      countdownCard.classList.add("is-past");
      countdownDays.textContent = `${Math.abs(daysLeft)}`;
      countdownLabel.textContent = Math.abs(daysLeft) === 1 ? "day past exam" : "days past exam";
    }
  }

  // Spaced repetition evaluation
  function getRevisionStatus(mistake, today = getTodayLocal()) {
    const addedDate = parseDateYMD(mistake.dateAdded);
    const daysSince = addedDate ? diffDays(addedDate, today) : 0;
    const completed = new Set(mistake.completedIntervals || []);

    const dueIntervals = INTERVALS.filter(
      (interval) => !completed.has(interval) && daysSince >= interval
    );

    const overdueBy =
      dueIntervals.length > 0 ? daysSince - Math.min(...dueIntervals) : 0;

    const allDone = INTERVALS.every((interval) => completed.has(interval));

    return {
      daysSince,
      completed,
      dueIntervals,
      isDue: dueIntervals.length > 0,
      isOverdue: overdueBy > 0,
      overdueBy,
      allDone,
    };
  }

  // Toast
  function showToast(message, isError = false) {
    toastEl.textContent = message;
    toastEl.classList.toggle("is-error", isError);
    toastEl.hidden = false;

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3000);
  }

  // Tabs
  function switchTab(tabName) {
    activeTab = tabName;

    tabButtons.forEach((btn) => {
      const isActive = btn.dataset.tab === tabName;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    });

    views.forEach((view) => {
      view.classList.toggle("active", view.id === `view-${tabName}`);
    });

    if (tabName === "revise") renderReviseView();
    if (tabName === "list") renderAllMistakesView();
    if (tabName === "summary") renderSummaryView();
  }

  // Card rendering
  function renderRevisionPills(status) {
    return INTERVALS.map((interval) => {
      let cls = "rev-pill";
      let text = `${interval}d`;
      if (status.completed.has(interval)) {
        cls += " done";
        text = `✓ ${interval}d`;
      } else if (status.dueIntervals.includes(interval)) {
        cls += status.daysSince > interval ? " overdue" : " due-now";
      }
      return `<span class="${cls}">${text}</span>`;
    }).join("");
  }

  function createMistakeCardHTML(mistake, status, mode) {
    const dueChips = [];
    if (mode === "revise" && status.isDue) {
      if (status.isOverdue) {
        dueChips.push(
          `<span class="chip chip-overdue">Overdue by ${status.overdueBy}d</span>`
        );
      } else {
        dueChips.push(`<span class="chip chip-due">Due today</span>`);
      }
      dueChips.push(
        `<span class="chip chip-stage">${status.dueIntervals
          .map((d) => `Day ${d}`)
          .join(", ")}</span>`
      );
    }

    const cardStateClass =
      mode === "revise" && status.isDue
        ? status.isOverdue
          ? "is-overdue"
          : "is-due"
        : "";

    const sourceHtml = mistake.source
      ? `<p class="card-source">${escapeHtml(mistake.source)}</p>`
      : "";

    const markReviewedBtn =
      mode === "revise" && status.isDue
        ? `<button type="button" class="btn btn-success btn-sm" data-action="review" data-id="${escapeHtml(
            mistake.id
          )}">Mark reviewed</button>`
        : "";

    return `
      <article class="mistake-card ${cardStateClass}" data-id="${escapeHtml(mistake.id)}">
        <div class="card-top">
          <div class="chip-row">
            <span class="chip chip-subject">${escapeHtml(mistake.subject)}</span>
            <span class="chip chip-reason-${escapeHtml(mistake.reason)}">${escapeHtml(
      REASON_LABELS[mistake.reason]
    )}</span>
            ${dueChips.join("")}
          </div>
          <span class="card-date">Added ${escapeHtml(formatDisplayDate(mistake.dateAdded))}</span>
        </div>

        <div>
          <h3 class="card-topic">${escapeHtml(mistake.topic)}</h3>
          ${sourceHtml}
        </div>

        <div class="card-method">
          <span class="card-method-label">Correct method</span>
          ${escapeHtml(mistake.correctMethod)}
        </div>

        <div class="card-footer">
          <div class="revision-progress" aria-label="Revision schedule">
            <span class="rev-label">Revisions:</span>
            ${renderRevisionPills(status)}
          </div>
          <div class="card-actions">
            ${markReviewedBtn}
            <button type="button" class="btn btn-secondary btn-sm" data-action="edit" data-id="${escapeHtml(
              mistake.id
            )}">Edit</button>
            <button type="button" class="btn btn-danger-outline btn-sm" data-action="delete" data-id="${escapeHtml(
              mistake.id
            )}">Delete</button>
          </div>
        </div>
      </article>
    `;
  }

  // Render views
  function updateBadges() {
    const today = getTodayLocal();
    const dueCount = mistakes.filter((m) => getRevisionStatus(m, today).isDue).length;

    dueBadge.textContent = String(dueCount);
    dueBadge.classList.toggle("has-due", dueCount > 0);
    totalBadge.textContent = String(mistakes.length);
  }

  function renderReviseView() {
    const today = getTodayLocal();
    const dueItems = mistakes
      .map((mistake) => ({ mistake, status: getRevisionStatus(mistake, today) }))
      .filter((item) => item.status.isDue)
      .sort((a, b) => {
        if (b.status.overdueBy !== a.status.overdueBy) {
          return b.status.overdueBy - a.status.overdueBy;
        }
        return a.mistake.dateAdded.localeCompare(b.mistake.dateAdded);
      });

    reviseCountLabel.textContent = `${dueItems.length} due`;

    if (dueItems.length === 0) {
      const hasAny = mistakes.length > 0;
      reviseList.innerHTML = `
        <div class="empty-state">
          <h3>${hasAny ? "All caught up for today!" : "No mistakes logged yet"}</h3>
          <p>${
            hasAny
              ? "Every due Day 1, Day 3, and Day 7 revision is complete."
              : "Add your first mistake and it will show up here 1, 3, and 7 days later for quick revision."
          }</p>
          <button type="button" class="btn btn-primary btn-sm" id="empty-add-revise">+ Add mistake</button>
        </div>
      `;
      const btn = document.getElementById("empty-add-revise");
      if (btn) btn.addEventListener("click", () => startNewMistake());
      return;
    }

    reviseList.innerHTML = dueItems
      .map(({ mistake, status }) => createMistakeCardHTML(mistake, status, "revise"))
      .join("");
  }

  function renderAllMistakesView() {
    const today = getTodayLocal();
    const subjectFilter = filterSubject.value;
    const reasonFilter = filterReason.value;

    const filtered = mistakes
      .filter((m) => (!subjectFilter || m.subject === subjectFilter))
      .filter((m) => (!reasonFilter || m.reason === reasonFilter))
      .sort((a, b) => {
        const cmp = b.dateAdded.localeCompare(a.dateAdded);
        if (cmp !== 0) return cmp;
        return b.createdAt - a.createdAt;
      });

    listCountLabel.textContent =
      filtered.length === mistakes.length
        ? `${mistakes.length} total`
        : `${filtered.length} of ${mistakes.length}`;

    if (filtered.length === 0) {
      const hasFilters = Boolean(subjectFilter || reasonFilter);
      mistakesList.innerHTML = `
        <div class="empty-state">
          <h3>${hasFilters ? "No mistakes match these filters" : "Your error log is empty"}</h3>
          <p>${
            hasFilters
              ? "Try changing or clearing the subject and reason filters."
              : "Start logging tricky GATE questions so you never repeat the same mistake."
          }</p>
          ${
            hasFilters
              ? `<button type="button" class="btn btn-secondary btn-sm" id="empty-clear-filters">Clear filters</button>`
              : `<button type="button" class="btn btn-primary btn-sm" id="empty-add-list">+ Add mistake</button>`
          }
        </div>
      `;
      const clearBtn = document.getElementById("empty-clear-filters");
      if (clearBtn) {
        clearBtn.addEventListener("click", () => {
          filterSubject.value = "";
          filterReason.value = "";
          renderAllMistakesView();
        });
      }
      const addBtn = document.getElementById("empty-add-list");
      if (addBtn) addBtn.addEventListener("click", () => startNewMistake());
      return;
    }

    mistakesList.innerHTML = filtered
      .map((m) => createMistakeCardHTML(m, getRevisionStatus(m, today), "list"))
      .join("");
  }

  function renderSummaryView() {
    const today = getTodayLocal();
    const total = mistakes.length;
    const dueCount = mistakes.filter((m) => getRevisionStatus(m, today).isDue).length;
    const completedAllCount = mistakes.filter(
      (m) => getRevisionStatus(m, today).allDone
    ).length;

    summaryStats.innerHTML = `
      <div class="stat-card">
        <div class="stat-value">${total}</div>
        <div class="stat-label">Total mistakes</div>
      </div>
      <div class="stat-card">
        <div class="stat-value ${dueCount > 0 ? "is-due" : ""}">${dueCount}</div>
        <div class="stat-label">Due / overdue today</div>
      </div>
      <div class="stat-card">
        <div class="stat-value is-done">${completedAllCount}</div>
        <div class="stat-label">Fully revised (1d, 3d, 7d)</div>
      </div>
    `;

    const subjectCounts = new Map(SUBJECTS.map((s) => [s, 0]));
    const reasonCounts = new Map(REASONS.map((r) => [r, 0]));

    for (const m of mistakes) {
      subjectCounts.set(m.subject, (subjectCounts.get(m.subject) || 0) + 1);
      reasonCounts.set(m.reason, (reasonCounts.get(m.reason) || 0) + 1);
    }

    const maxSubject = Math.max(1, ...subjectCounts.values());
    summaryBySubject.innerHTML = SUBJECTS.map((subject) => {
      const count = subjectCounts.get(subject) || 0;
      const pct = count === 0 ? 0 : Math.round((count / maxSubject) * 100);
      return `
        <div class="bar-row">
          <span class="bar-name">${escapeHtml(subject)}</span>
          <div class="bar-track" aria-hidden="true">
            <div class="bar-fill" style="width: ${pct}%"></div>
          </div>
          <span class="bar-count">${count}</span>
        </div>
      `;
    }).join("");

    const maxReason = Math.max(1, ...reasonCounts.values());
    summaryByReason.innerHTML = REASONS.map((reason) => {
      const count = reasonCounts.get(reason) || 0;
      const pct = count === 0 ? 0 : Math.round((count / maxReason) * 100);
      return `
        <div class="bar-row">
          <span class="bar-name">${escapeHtml(REASON_LABELS[reason])}</span>
          <div class="bar-track" aria-hidden="true">
            <div class="bar-fill reason-${escapeHtml(reason)}" style="width: ${pct}%"></div>
          </div>
          <span class="bar-count">${count}</span>
        </div>
      `;
    }).join("");
  }

  function renderAll() {
    renderCountdown();
    updateBadges();
    renderReviseView();
    renderAllMistakesView();
    renderSummaryView();
  }

  // Form helpers
  function clearFormErrors() {
    form.querySelectorAll(".field").forEach((f) => f.classList.remove("invalid"));
    form.querySelectorAll(".field-error").forEach((e) => (e.textContent = ""));
  }

  function setFieldError(inputEl, errId, message) {
    inputEl.closest(".field").classList.add("invalid");
    document.getElementById(errId).textContent = message;
  }

  function resetFormToAddMode() {
    clearFormErrors();
    form.reset();
    editingIdInput.value = "";
    fieldDate.value = formatDateYMD(getTodayLocal());
    formHeading.textContent = "Add a mistake";
    formDesc.textContent =
      "Log what went wrong so it comes back for Day 1, Day 3, and Day 7 revision.";
    btnSubmitForm.textContent = "Save mistake";
    btnCancelEdit.hidden = true;
    document.getElementById("tab-add").textContent = "+ Add mistake";
  }

  function startNewMistake() {
    resetFormToAddMode();
    switchTab("add");
    fieldSubject.focus();
  }

  function startEditMistake(id) {
    const mistake = mistakes.find((m) => m.id === id);
    if (!mistake) return;

    returnTabAfterEdit = activeTab === "add" ? "list" : activeTab;
    clearFormErrors();

    editingIdInput.value = mistake.id;
    fieldSubject.value = mistake.subject;
    fieldReason.value = mistake.reason;
    fieldTopic.value = mistake.topic;
    fieldSource.value = mistake.source;
    fieldDate.value = mistake.dateAdded;
    fieldMethod.value = mistake.correctMethod;

    formHeading.textContent = "Edit mistake";
    formDesc.textContent = "Update the details below and save your changes.";
    btnSubmitForm.textContent = "Update mistake";
    btnCancelEdit.hidden = false;
    document.getElementById("tab-add").textContent = "Edit mistake";

    switchTab("add");
    fieldTopic.focus();
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    clearFormErrors();

    const subject = fieldSubject.value.trim();
    const reason = fieldReason.value.trim();
    const topic = fieldTopic.value.trim();
    const source = fieldSource.value.trim();
    const dateAdded = fieldDate.value.trim();
    const correctMethod = fieldMethod.value.trim();

    let isValid = true;
    if (!SUBJECTS.includes(subject)) {
      setFieldError(fieldSubject, "err-subject", "Please choose a subject.");
      isValid = false;
    }
    if (!REASONS.includes(reason)) {
      setFieldError(fieldReason, "err-reason", "Please choose a reason.");
      isValid = false;
    }
    if (!topic) {
      setFieldError(fieldTopic, "err-topic", "Please enter a topic.");
      isValid = false;
    }
    if (!parseDateYMD(dateAdded)) {
      setFieldError(fieldDate, "err-date", "Please pick a valid date.");
      isValid = false;
    }
    if (!correctMethod) {
      setFieldError(
        fieldMethod,
        "err-method",
        "Please write the correct method or takeaway."
      );
      isValid = false;
    }

    if (!isValid) return;

    const editingId = editingIdInput.value;
    if (editingId) {
      const idx = mistakes.findIndex((m) => m.id === editingId);
      if (idx !== -1) {
        mistakes[idx] = {
          ...mistakes[idx],
          subject,
          reason,
          topic,
          source,
          dateAdded,
          correctMethod,
          updatedAt: Date.now(),
        };
        saveMistakes();
        renderAll();
        resetFormToAddMode();
        switchTab(returnTabAfterEdit);
        showToast("Mistake updated.");
      }
      return;
    }

    const newMistake = {
      id: generateId(),
      subject,
      reason,
      topic,
      source,
      dateAdded,
      correctMethod,
      completedIntervals: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    mistakes.push(newMistake);
    saveMistakes();
    renderAll();
    resetFormToAddMode();
    showToast("Mistake saved to your log.");
  }

  // Actions
  function handleMarkReviewed(id) {
    const mistake = mistakes.find((m) => m.id === id);
    if (!mistake) return;

    const status = getRevisionStatus(mistake);
    if (!status.isDue) return;

    const updated = new Set([...mistake.completedIntervals, ...status.dueIntervals]);
    mistake.completedIntervals = Array.from(updated).sort((a, b) => a - b);
    mistake.updatedAt = Date.now();

    saveMistakes();
    renderAll();

    const stagesText = status.dueIntervals.map((d) => `Day ${d}`).join(", ");
    showToast(`Marked reviewed (${stagesText}).`);
  }

  function openDeleteModal(id) {
    const mistake = mistakes.find((m) => m.id === id);
    if (!mistake) return;
    pendingDeleteId = id;
    deleteModalText.textContent = `Delete "${mistake.topic}" (${mistake.subject})? This cannot be undone.`;
    deleteModal.hidden = false;
    deleteConfirmBtn.focus();
  }

  function closeDeleteModal() {
    pendingDeleteId = null;
    deleteModal.hidden = true;
  }

  function confirmDelete() {
    if (!pendingDeleteId) return;
    mistakes = mistakes.filter((m) => m.id !== pendingDeleteId);
    if (editingIdInput.value === pendingDeleteId) {
      resetFormToAddMode();
    }
    saveMistakes();
    closeDeleteModal();
    renderAll();
    showToast("Mistake deleted.");
  }

  // Export / Import
  function exportData() {
    const payload = {
      app: "GATE Error Log",
      examDate: EXAM_DATE_STR,
      version: 1,
      exportedAt: new Date().toISOString(),
      mistakes,
    };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = `gate-error-log-backup-${formatDateYMD(getTodayLocal())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    showToast(`Exported ${mistakes.length} mistake${mistakes.length === 1 ? "" : "s"}.`);
  }

  function triggerImportPicker() {
    importFileInput.value = "";
    importFileInput.click();
  }

  function handleImportFile(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const rawList = Array.isArray(parsed)
          ? parsed
          : parsed && Array.isArray(parsed.mistakes)
            ? parsed.mistakes
            : null;

        if (!rawList) {
          showToast("Invalid JSON format. Expected a GATE Error Log backup.", true);
          return;
        }

        const validItems = rawList.map(sanitizeMistake).filter(Boolean);
        if (rawList.length > 0 && validItems.length === 0) {
          showToast("No valid mistake entries found in that file.", true);
          return;
        }

        if (mistakes.length === 0) {
          mistakes = validItems;
          saveMistakes();
          renderAll();
          showToast(`Imported ${validItems.length} mistake${validItems.length === 1 ? "" : "s"}.`);
          return;
        }

        pendingImportItems = validItems;
        const skipped = rawList.length - validItems.length;
        const skippedNote = skipped > 0 ? ` (${skipped} invalid skipped.)` : "";
        importModalText.textContent = `Found ${validItems.length} valid mistake${
          validItems.length === 1 ? "" : "s"
        } in the file.${skippedNote} You currently have ${mistakes.length}. How would you like to import?`;
        importModal.hidden = false;
        importMergeBtn.focus();
      } catch {
        showToast("Could not read JSON file. Please check the file contents.", true);
      }
    };
    reader.onerror = () => {
      showToast("Failed to read the selected file.", true);
    };
    reader.readAsText(file);
  }

  function closeImportModal() {
    pendingImportItems = null;
    importModal.hidden = true;
  }

  function applyImportMerge() {
    if (!pendingImportItems) return;
    const existingIds = new Set(mistakes.map((m) => m.id));
    let added = 0;

    for (const item of pendingImportItems) {
      if (!existingIds.has(item.id)) {
        mistakes.push(item);
        existingIds.add(item.id);
        added += 1;
      }
    }

    saveMistakes();
    closeImportModal();
    renderAll();
    showToast(`Merged backup: added ${added} new mistake${added === 1 ? "" : "s"}.`);
  }

  function applyImportReplace() {
    if (!pendingImportItems) return;
    mistakes = pendingImportItems;
    resetFormToAddMode();
    saveMistakes();
    closeImportModal();
    renderAll();
    showToast(`Replaced data with ${mistakes.length} mistake${mistakes.length === 1 ? "" : "s"}.`);
  }

  // Event delegation for cards
  function handleCardActionClick(event) {
    const btn = event.target.closest("button[data-action]");
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === "review") handleMarkReviewed(id);
    if (action === "edit") startEditMistake(id);
    if (action === "delete") openDeleteModal(id);
  }

  // Wire up events
  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  reviseList.addEventListener("click", handleCardActionClick);
  mistakesList.addEventListener("click", handleCardActionClick);

  filterSubject.addEventListener("change", renderAllMistakesView);
  filterReason.addEventListener("change", renderAllMistakesView);
  btnClearFilters.addEventListener("click", () => {
    filterSubject.value = "";
    filterReason.value = "";
    renderAllMistakesView();
  });

  form.addEventListener("submit", handleFormSubmit);
  btnCancelEdit.addEventListener("click", () => {
    resetFormToAddMode();
    switchTab(returnTabAfterEdit);
  });
  btnResetForm.addEventListener("click", () => {
    if (editingIdInput.value) {
      startEditMistake(editingIdInput.value);
    } else {
      resetFormToAddMode();
    }
  });

  document.getElementById("btn-export").addEventListener("click", exportData);
  document.getElementById("btn-import").addEventListener("click", triggerImportPicker);
  document.getElementById("btn-export-summary").addEventListener("click", exportData);
  document.getElementById("btn-import-summary").addEventListener("click", triggerImportPicker);
  importFileInput.addEventListener("change", handleImportFile);

  deleteCancelBtn.addEventListener("click", closeDeleteModal);
  deleteConfirmBtn.addEventListener("click", confirmDelete);
  deleteModal.addEventListener("click", (e) => {
    if (e.target === deleteModal) closeDeleteModal();
  });

  importCancelBtn.addEventListener("click", closeImportModal);
  importMergeBtn.addEventListener("click", applyImportMerge);
  importReplaceBtn.addEventListener("click", applyImportReplace);
  importModal.addEventListener("click", (e) => {
    if (e.target === importModal) closeImportModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!deleteModal.hidden) closeDeleteModal();
      if (!importModal.hidden) closeImportModal();
    }
  });

  // Init
  resetFormToAddMode();
  renderAll();
})();
