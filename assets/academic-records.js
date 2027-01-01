(function () {
    const GRADE_LEVELS = ['K', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
    const KINDERGARTEN_GRADES = new Set(['K', 'K3', 'K4', 'K5']);
    const HIGH_SCHOOL_GRADES = new Set(['9', '10', '11', '12']);
    const STUDENT_ACCENT_CLASSES = [
        'ar-accent-student-a',
        'ar-accent-student-b',
        'ar-accent-student-c',
        'ar-accent-student-d',
        'ar-accent-student-e',
    ];

    function getStudentAccentClass(studentIndex) {
        return STUDENT_ACCENT_CLASSES[studentIndex % STUDENT_ACCENT_CLASSES.length];
    }
    const COURSE_TYPES = [
        { id: 'english', label: 'English', placeholder: 'e.g. English 10' },
        { id: 'math', label: 'Math', placeholder: 'e.g. Geometry' },
        { id: 'science', label: 'Science', placeholder: 'e.g. Biology' },
        { id: 'history', label: 'History', placeholder: 'e.g. World History' },
        { id: 'elective', label: 'Elective', placeholder: 'e.g. Spanish I' },
        { id: 'reading', label: 'Reading', placeholder: 'e.g. Reading' },
        { id: 'bible', label: 'Bible', placeholder: 'e.g. Bible' },
        { id: 'pe', label: 'PE', placeholder: 'e.g. Physical Education' },
        { id: 'other', label: 'Other', placeholder: 'Course name' },
    ];

    const TRANSCRIPT_COURSE_TYPES = ['english', 'math', 'science', 'history', 'elective'];
    const AL_GRAD_CREDIT_REQUIREMENTS = {
        english: 4,
        math: 4,
        science: 4,
        history: 4,
        elective: 8,
    };

    const LOWER_GRADE_SEED_TYPES = ['english', 'math', 'science', 'history', 'reading', 'bible', 'pe'];
    const HS_SEED_TYPES = ['english', 'math', 'science', 'history', 'elective'];

    const PROGRESS_TASK_PREFIX = 'Progress Report —';
    const PROGRESS_TASK_URL_PREFIX = 'hub://progress-report/';
    const PROGRESS_TASK_CATEGORY = 'Progress Report (Task)';

    const LETTER_GRADE_SCALE = [
        { letter: 'A', range: '90–100%' },
        { letter: 'B', range: '80–89%' },
        { letter: 'C', range: '70–79%' },
        { letter: 'D', range: '60–69%' },
        { letter: 'F', range: 'Below 60%' },
    ];

    function percentToGpa(percent) {
        const value = parsePercent(percent);
        if (value === null) return null;
        if (value >= 90) return 4.0;
        if (value >= 80) return 3.0;
        if (value >= 70) return 2.0;
        if (value >= 60) return 1.0;
        return 0.0;
    }

    function courseTypeMeta(typeId) {
        return COURSE_TYPES.find((item) => item.id === typeId) || COURSE_TYPES[COURSE_TYPES.length - 1];
    }

    function parsePercent(value) {
        const raw = String(value ?? '').trim().replace(/%/g, '');
        if (!raw) return null;
        const num = Number(raw);
        if (!Number.isFinite(num) || num < 0 || num > 100) return null;
        return Math.round(num * 10) / 10;
    }

    function parseLetterGrade(value) {
        const letter = String(value ?? '').trim().toUpperCase().charAt(0);
        return 'ABCDEF'.includes(letter) ? letter : null;
    }

    function looksLikeLetterGrade(value) {
        const raw = String(value ?? '').trim();
        if (!raw) return false;
        if (parsePercent(raw) !== null) return false;
        return parseLetterGrade(raw) !== null;
    }

    function assertHighSchoolPercentGrades(entries, gradeLevel, contextLabel = 'grades') {
        if (!isHighSchoolGrade(gradeLevel)) return;

        for (const entry of entries) {
            const name = String(entry.course_name || '').trim() || 'a course';
            const checks = [
                ['semester_1_grade', 'Semester 1'],
                ['semester_2_grade', 'Semester 2'],
            ];
            for (const [field, label] of checks) {
                const value = String(entry[field] || '').trim();
                if (!value || !looksLikeLetterGrade(value)) continue;
                throw new Error(
                    `High school ${label.toLowerCase()} ${contextLabel} for "${name}" must be percentages, not letters. Use the Letter-to-percentage chart at the top of the page.`
                );
            }
        }
    }

    function letterToMidPercent(letter) {
        const map = { A: 95, B: 85, C: 75, D: 65, F: 50 };
        return map[letter] ?? null;
    }

    function isPassingGrade(value, requirePercent) {
        const percent = parsePercent(value);
        if (percent !== null) return percent >= 60;
        if (requirePercent) return false;
        const letter = parseLetterGrade(value);
        if (!letter) return false;
        return letter !== 'F';
    }

    function hasSemester1DeadlinePassed(schoolYear, date = new Date()) {
        const startYear = parseInt(String(schoolYear).split('-')[0], 10);
        if (!Number.isFinite(startYear)) return false;
        const deadlineEnd = new Date(startYear, 11, 31, 23, 59, 59, 999);
        return date.getTime() > deadlineEnd.getTime();
    }

    function isSemester2Open(yearRecord, date = new Date()) {
        if (!yearRecord || yearRecord.entry_type === 'backfill') return true;
        if (yearRecord.admin_reopened_at) return true;
        // Once Semester 2 has been submitted, it stays reachable for corrections until the year is confirmed.
        if (yearRecord.entry_type === 'current' && yearRecord.semester_2_submitted_at && !yearRecord.semester_2_locked) return true;
        return hasSemester1DeadlinePassed(yearRecord.school_year, date);
    }

    function semester1DeadlineLabel(schoolYear) {
        const startYear = parseInt(String(schoolYear).split('-')[0], 10);
        return Number.isFinite(startYear) ? `Dec 31, ${startYear}` : 'Dec 31';
    }

    function getCalendarSemester(schoolYear, date = new Date()) {
        const parts = String(schoolYear || '').split('-');
        const startYear = parseInt(parts[0], 10);
        const endYear = parseInt(parts[1], 10);
        if (!Number.isFinite(startYear) || !Number.isFinite(endYear)) return '1';

        const year = date.getFullYear();
        const month = date.getMonth() + 1;

        if (year === startYear && month >= 7) return '1';
        if (year === endYear && month >= 1 && month <= 5) return '2';
        if (year === startYear && month <= 6) return '1';
        if (year === endYear && month >= 6) return '2';
        return '1';
    }

    function computeFinalGrade(s1, s2, requirePercent) {
        const p1 = parsePercent(s1);
        const p2 = parsePercent(s2);
        const hasS1 = String(s1 ?? '').trim();
        const hasS2 = String(s2 ?? '').trim();

        if (requirePercent) {
            if (p1 !== null && p2 !== null) return String(Math.round((p1 + p2) / 2));
            if (p1 !== null && !hasS2) return String(p1);
            if (p2 !== null && !hasS1) return String(p2);
            return '';
        }

        if (p1 !== null && p2 !== null) return String(Math.round((p1 + p2) / 2));
        if (p1 !== null && !hasS2) return String(p1);
        if (p2 !== null && !hasS1) return String(p2);
        return '';
    }

    function getEffectiveFinal(entry, gradeLevel) {
        const requirePercent = isHighSchoolGrade(gradeLevel);
        const computed = computeFinalGrade(entry.semester_1_grade, entry.semester_2_grade, requirePercent);
        if (requirePercent) return computed;
        if (computed) return computed;
        return String(entry.final_grade || '').trim();
    }

    function canEditGradeField(yearRecord, field, gradeLevel) {
        if (!yearRecord) return false;

        if (yearRecord.entry_type === 'backfill') {
            if (!canEditSemester(yearRecord, '1')) return false;
            if (field === 'final_grade' && isHighSchoolGrade(gradeLevel)) return false;
            return field === 'semester_1_grade' || field === 'semester_2_grade' || field === 'final_grade';
        }

        const reopened = Boolean(yearRecord.admin_reopened_at);
        const sem2Open = isSemester2Open(yearRecord);
        const editSem1 = canEditSemester(yearRecord, '1');
        const editSem2 = canEditSemester(yearRecord, '2');
        const requirePercent = isHighSchoolGrade(gradeLevel);

        if (field === 'semester_1_grade') {
            return editSem1;
        }
        if (field === 'semester_2_grade') {
            return editSem2 && (reopened || sem2Open);
        }
        if (field === 'final_grade') {
            if (requirePercent) return false;
            return editSem2 && (reopened || sem2Open);
        }
        return false;
    }

    function gradePlaceholder(gradeLevel, kind) {
        const requirePercent = isHighSchoolGrade(gradeLevel);
        if (requirePercent) {
            if (kind === 's1') return 'e.g. 88';
            if (kind === 's2') return 'e.g. 91';
            return 'Auto';
        }
        if (kind === 'final') return 'Letter or %';
        return 'A–F or %';
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function escapeJsString(value) {
        return String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    }

    function isKindergartenGrade(level) {
        return KINDERGARTEN_GRADES.has(String(level || '').trim());
    }

    function formatGradeLabel(level) {
        const raw = String(level || '').trim();
        if (!raw) return '—';
        if (isKindergartenGrade(raw)) return 'K';
        return `Grade ${raw}`;
    }

    function parseAttendanceDays(value) {
        const raw = String(value ?? '').trim();
        if (!raw) return null;
        const num = Number(raw);
        if (!Number.isFinite(num) || num < 0 || num > 200 || Math.floor(num) !== num) return null;
        return num;
    }

    const ACCORDION_CHEVRON_SVG = '<svg class="ar-accordion-chevron-icon" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    function buildAccordionCloseButton(label) {
        return `
            <button type="button" class="ar-accordion-close-btn" data-ar-collapse>
                <span class="ar-accordion-close-icon" aria-hidden="true">←</span>
                ${escapeHtml(label)}
            </button>
        `;
    }

    function buildAccordionCloseBar(label, bottom = false) {
        const bottomClass = bottom ? ' ar-accordion-closebar--bottom' : '';
        return `<div class="ar-accordion-closebar${bottomClass}">${buildAccordionCloseButton(label)}</div>`;
    }

    function wrapAccordionBody(bodyHtml, closeLabel) {
        return `
            <div class="ar-accordion-body">${bodyHtml}</div>
            ${buildAccordionCloseBar(closeLabel, true)}
        `;
    }

    function buildStudentOpenButtonHtml(studentId) {
        return `
            <button type="button"
                    class="ar-add-close-btn ar-student-open-btn"
                    data-ar-student-open="${escapeHtml(studentId)}"
                    aria-label="Open student record">
                <span class="ar-add-close-icon" aria-hidden="true">›</span>
                <span>Open</span>
            </button>
        `;
    }

    function buildStudentCloseButtonHtml(studentId) {
        return `
            <button type="button"
                    class="ar-add-close-btn ar-student-close-btn"
                    data-ar-student-close="${escapeHtml(studentId)}"
                    aria-label="Close student record">
                <span class="ar-add-close-icon" aria-hidden="true">×</span>
                <span>Close</span>
            </button>
        `;
    }

    function buildAccordionSummary(options = {}) {
        const {
            leftHtml,
            rightHtml = '',
            hint = 'Tap to open',
            hintOpen = '',
            extraClass = '',
            trailingActionHtml = '',
        } = options;

        const hintHtml = hintOpen
            ? `
                <span class="ar-accordion-hint ar-accordion-hint--closed">${escapeHtml(hint)}</span>
                <span class="ar-accordion-hint ar-accordion-hint--open">${escapeHtml(hintOpen)}</span>
            `
            : `<span class="ar-accordion-hint">${escapeHtml(hint)}</span>`;

        return `
            <summary class="ar-accordion-trigger ar-summary-row list-none ${extraClass}">
                <span class="ar-accordion-leading ar-summary-left">
                    <span class="ar-accordion-chevron">${ACCORDION_CHEVRON_SVG}</span>
                    <span class="ar-accordion-label">${leftHtml}</span>
                </span>
                ${rightHtml ? `<span class="ar-summary-right">${rightHtml}</span>` : ''}
                ${hintHtml}
                ${trailingActionHtml}
            </summary>
        `;
    }

    function buildStudentPanelSummary(student, options = {}) {
        const {
            gradeLabel = '',
            statusLabel = '',
            creditHeaderHtml = '',
            rightExtraHtml = '',
            isFocused = false,
            extraClass = 'px-5 py-4 cursor-pointer',
        } = options;

        return buildAccordionSummary({
            leftHtml: `
                <span class="ar-student-panel-heading">
                    <span class="ar-supplemental-eyebrow">Student</span>
                    <span class="ar-student-panel-name">${escapeHtml(studentDisplayName(student))}</span>
                </span>
            `,
            rightHtml: `
                <span class="ar-student-panel-meta">
                    ${rightExtraHtml}
                    <span class="ar-student-panel-meta-line">${escapeHtml(gradeLabel)} · ${escapeHtml(statusLabel)}</span>
                    ${creditHeaderHtml}
                </span>
            `,
            hint: 'Tap student to open',
            hintOpen: 'Tap student to close',
            extraClass,
            trailingActionHtml: `${buildStudentOpenButtonHtml(student.id)}${buildStudentCloseButtonHtml(student.id)}`,
        });
    }

    function buildSupplementalCardHeader(eyebrow, title, trailingHtml = '') {
        return `
            <div class="ar-supplemental-card-header">
                <div>
                    <p class="ar-supplemental-eyebrow">${escapeHtml(eyebrow)}</p>
                    <h4 class="ar-supplemental-title">${escapeHtml(title)}</h4>
                </div>
                ${trailingHtml}
            </div>
        `;
    }

    function buildSupplementalStatusCard(message, options = {}) {
        const {
            eyebrow = 'Status',
            title = 'Submission',
            complete = true,
        } = options;
        const statusClass = complete ? 'ar-supplemental-status' : 'ar-supplemental-muted';
        return `
            <div class="ar-supplemental-card ${complete ? 'ar-accent-status-complete' : 'ar-accent-status-pending'} ar-submit-panel${complete ? ' ar-submit-panel--complete' : ''}">
                ${buildSupplementalCardHeader(eyebrow, title)}
                <p class="${statusClass}">${escapeHtml(message)}</p>
            </div>
        `;
    }

    function buildAttendanceHtml(yearRecord, options = {}) {
        const readonly = options.readonly || false;
        const editS1 = canEditSemester(yearRecord, '1') && !readonly;
        const sem2Open = isSemester2Open(yearRecord);
        const editS2 = canEditSemester(yearRecord, '2') && sem2Open && !readonly;
        const s2Pending = canEditSemester(yearRecord, '2') && !sem2Open && !readonly
            && yearRecord.entry_type === 'current';
        const s1Value = yearRecord.semester_1_attendance_days ?? '';
        const s2Value = yearRecord.semester_2_attendance_days ?? '';
        const s1Display = s1Value === '' || s1Value === null ? '' : String(s1Value);
        const s2Display = s2Value === '' || s2Value === null ? '' : String(s2Value);
        const total = (parseAttendanceDays(s1Display) ?? 0) + (parseAttendanceDays(s2Display) ?? 0);
        const hasAny = parseAttendanceDays(s1Display) !== null || parseAttendanceDays(s2Display) !== null;

        return `
            <div class="ar-supplemental-card ar-accent-attendance ar-attendance-panel" data-ar-attendance="${yearRecord.id}">
                ${buildSupplementalCardHeader('Required', 'Attendance')}
                <p class="ar-supplemental-lead">Enter the number of <strong>school days attended</strong> each semester. Total updates automatically.</p>
                <div class="ar-attendance-grid">
                    <div class="ar-attendance-field">
                        <label class="ar-field-label">Semester 1 days</label>
                        <input type="number" min="0" max="200" step="1" inputmode="numeric"
                               class="ar-supplemental-input"
                               value="${escapeHtml(s1Display)}"
                               data-field="semester_1_attendance_days"
                               placeholder="e.g. 88"
                               ${editS1 ? '' : 'readonly'}>
                    </div>
                    <div class="ar-attendance-field${s2Pending ? ' ar-semester-field--pending' : ''}">
                        <label class="ar-field-label">Semester 2 days</label>
                        <input type="number" min="0" max="200" step="1" inputmode="numeric"
                               class="ar-supplemental-input${s2Pending ? ' ar-supplemental-input--pending' : ''}"
                               value="${escapeHtml(s2Display)}"
                               data-field="semester_2_attendance_days"
                               placeholder="e.g. 90"
                               ${editS2 ? '' : 'readonly'}
                               ${s2Pending ? 'disabled' : ''}>
                    </div>
                    <div class="ar-attendance-field">
                        <label class="ar-field-label">Total days</label>
                        <input type="text" readonly tabindex="-1"
                               class="ar-supplemental-input ar-supplemental-input--readonly"
                               value="${hasAny ? String(total) : ''}"
                               data-field="attendance_total"
                               placeholder="Auto-calculated">
                    </div>
                </div>
            </div>
        `;
    }

    function collectAttendanceFromPanel(yearRecordId) {
        const panel = document.querySelector(`[data-ar-attendance="${yearRecordId}"]`);
        if (!panel) return {};
        return {
            semester_1_attendance_days: parseAttendanceDays(
                panel.querySelector('[data-field="semester_1_attendance_days"]')?.value
            ),
            semester_2_attendance_days: parseAttendanceDays(
                panel.querySelector('[data-field="semester_2_attendance_days"]')?.value
            ),
        };
    }

    function validateAttendanceForSubmit(yearRecord, semesterKey, attendance) {
        if (yearRecord.entry_type === 'backfill') {
            if (attendance.semester_1_attendance_days === null) {
                throw new Error('Enter Semester 1 attendance (school days attended) before submitting.');
            }
            if (attendance.semester_2_attendance_days === null) {
                throw new Error('Enter Semester 2 attendance (school days attended) before submitting.');
            }
            return;
        }

        if (semesterKey === '1' && attendance.semester_1_attendance_days === null) {
            throw new Error('Enter Semester 1 attendance (school days attended) before submitting.');
        }

        if (semesterKey === '2') {
            if (attendance.semester_1_attendance_days === null) {
                throw new Error('Semester 1 attendance is missing. Reopen with the school office if needed.');
            }
            if (attendance.semester_2_attendance_days === null) {
                throw new Error('Enter Semester 2 attendance (school days attended) before submitting.');
            }
        }
    }

    function bindAccordionControls(root) {
        if (!root) return;

        root.querySelectorAll('[data-ar-collapse]').forEach((button) => {
            if (button.dataset.arCollapseBound === '1') return;
            button.dataset.arCollapseBound = '1';
            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                const details = button.closest('details');
                if (!details) return;
                details.querySelectorAll('details').forEach((nested) => nested.removeAttribute('open'));
                details.removeAttribute('open');
                const summary = details.querySelector('summary');
                if (summary) {
                    summary.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            });
        });
    }

    const ADD_MODE_STUDENT = 'student';
    const ADD_MODE_PRIOR = 'prior';

    function getYearStatusLabel(yearRecord) {
        if (!yearRecord) return 'No record';
        if (yearRecord.entry_type === 'backfill') {
            return yearRecord.year_locked ? 'Complete' : 'In progress';
        }
        return getProgressStatusLabel(yearRecord, yearRecord.grade_level);
    }

    function formatSchoolYearTabLabel(schoolYear) {
        const parts = String(schoolYear).split('-');
        if (parts.length === 2) {
            const end = parts[1].slice(-2);
            return `${parts[0]}–${end}`;
        }
        return schoolYear;
    }

    function sortSchoolYearsForDisplay(years, activeSchoolYear) {
        return [...years].sort((a, b) => {
            const aCurrent = a.school_year === activeSchoolYear && a.entry_type === 'current';
            const bCurrent = b.school_year === activeSchoolYear && b.entry_type === 'current';
            if (aCurrent !== bCurrent) return aCurrent ? -1 : 1;
            return String(b.school_year).localeCompare(String(a.school_year));
        });
    }

    function buildYearTabButton(studentId, yearRecord, isActive) {
        const label = formatSchoolYearTabLabel(yearRecord.school_year);
        const fullLabel = yearRecord.school_year;
        return `
            <button type="button"
                    class="ar-year-tab-btn hub-tab-btn ${isActive ? 'is-active' : ''}"
                    role="tab"
                    aria-selected="${isActive ? 'true' : 'false'}"
                    title="${escapeHtml(fullLabel)}"
                    data-ar-student-tab="${studentId}"
                    data-ar-year-tab="${yearRecord.id}"
                    onclick="window.AcademicRecords.showStudentYearTab('${studentId}', '${yearRecord.id}')">
                <span class="ar-year-tab-short">${escapeHtml(label)}</span>
                <span class="ar-year-tab-full">${escapeHtml(fullLabel)}</span>
            </button>
        `;
    }

    function buildYearTabPanel(studentId, yearRecordId, content, isActive) {
        return `
            <div class="ar-year-tab-panel ${isActive ? '' : 'hidden'}"
                 role="tabpanel"
                 data-ar-year-panel="${yearRecordId}"
                 data-ar-student-panel="${studentId}"
                 data-ar-year-loaded="1">${content}</div>
        `;
    }

    function buildLazyYearTabPanel(studentId, yearRecordId, isActive) {
        const loading = isActive
            ? '<div class="ar-year-panel-loading text-sm text-slate-500 py-2">Loading year details...</div>'
            : '';
        return `
            <div class="ar-year-tab-panel ${isActive ? '' : 'hidden'}"
                 role="tabpanel"
                 data-ar-year-panel="${yearRecordId}"
                 data-ar-student-panel="${studentId}"
                 data-ar-year-lazy="1">${loading}</div>
        `;
    }

    function buildStudentYearTabsShell(studentId, tabButtonsHtml, tabPanelsHtml, activeYearId, defaultYearId) {
        return `
            <div class="ar-student-year-tabs"
                 data-ar-student-tabs="${studentId}"
                 data-ar-active-year="${activeYearId || ''}"
                 data-ar-default-year="${defaultYearId || ''}">
                <div class="ar-year-tab-group hub-tab-group" role="tablist" aria-label="School years">
                    ${tabButtonsHtml}
                </div>
                <div class="ar-year-tab-panels">${tabPanelsHtml}</div>
            </div>
        `;
    }

    function getStudentTabsContainer(studentId) {
        return document.querySelector(`#academic-records-root [data-ar-student-tabs="${studentId}"]`)
            || document.querySelector(`.ar-admin-records-root [data-ar-student-tabs="${studentId}"]`);
    }

    function showStudentYearTab(studentId, yearRecordId) {
        const container = getStudentTabsContainer(studentId);
        if (!container) return;

        container.dataset.arActiveYear = yearRecordId;
        container.querySelectorAll('[data-ar-year-tab]').forEach((button) => {
            const isActive = button.dataset.arYearTab === yearRecordId;
            button.classList.toggle('is-active', isActive);
            button.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
        container.querySelectorAll('[data-ar-year-panel]').forEach((panel) => {
            panel.classList.toggle('hidden', panel.dataset.arYearPanel !== yearRecordId);
        });

        void ensureYearPanelLoaded(studentId, yearRecordId);
    }

    function bindYearPanelEvents(panel) {
        bindGradeTableEvents(panel || document);
        const root = panel?.closest('#academic-records-root, .ar-admin-records-root')
            || document.getElementById('academic-records-root');
        if (root) {
            bindAttendanceEvents(root);
            bindTranscriptHandlers(root);
            bindBackToStudentTop(root);
        }
        void hydrateCumulativeCredits(panel);
    }

    async function ensureYearPanelLoaded(studentId, yearRecordId) {
        const container = getStudentTabsContainer(studentId);
        if (!container) return;

        const panel = container.querySelector(`[data-ar-year-panel="${yearRecordId}"]`);
        if (!panel || panel.dataset.arYearLoaded === '1') return;

        const ctx = recordsLoadContext;
        const student = ctx?.studentsById?.[studentId];
        const yearRecord = ctx?.yearRecordsById?.[yearRecordId];
        if (!student || !yearRecord) return;

        panel.innerHTML = '<div class="text-sm text-slate-500 py-2">Loading year details...</div>';

        let entries = ctx?.entriesByYearId?.[yearRecordId];
        if (!entries) {
            entries = await fetchGradeEntries(yearRecordId);
            if (ctx?.entriesByYearId) {
                ctx.entriesByYearId[yearRecordId] = entries;
            }
        }
        rememberYearEntries(yearRecordId, entries);

        const detailOptions = ctx?.readonly
            ? { readonly: true, admin: Boolean(ctx.admin) }
            : {};
        panel.innerHTML = buildSchoolYearDetailHtml(yearRecord, entries, student, detailOptions);
        panel.dataset.arYearLoaded = '1';
        panel.removeAttribute('data-ar-year-lazy');
        bindYearPanelEvents(panel);
    }

    function resetStudentYearTab(studentId) {
        const container = getStudentTabsContainer(studentId);
        const defaultYearId = container?.dataset.arDefaultYear;
        if (container && defaultYearId) {
            showStudentYearTab(studentId, defaultYearId);
        }
    }

    function sanitizeStorageFileName(name) {
        return String(name || 'file').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
    }

    function buildTranscriptStoragePath(userId, yearRecordId, fileName) {
        return `${userId}/academic-records/transcripts/${yearRecordId}/${Date.now()}-${sanitizeStorageFileName(fileName)}`;
    }

    function getFixedHeaderOffset(extra = 12) {
        const nav = document.querySelector('nav.sticky');
        const navHeight = nav ? nav.getBoundingClientRect().height : 0;
        return navHeight + extra;
    }

    function scrollToElementWithOffset(element, options = {}) {
        if (!element) return;
        const { behavior = 'smooth', extra = 12 } = options;
        const offset = getFixedHeaderOffset(extra);
        const top = element.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({ top: Math.max(0, top), behavior });
    }

    function scrollToStudentTop(studentId) {
        scrollToStudentPanel(studentId);
    }

    function scrollToStudentPanel(studentId, options = {}) {
        if (!studentId) return;
        const { behavior = 'smooth' } = options;
        const scrollToPanel = () => {
            const panel = document.getElementById(`student-panel-${studentId}`);
            if (!panel) return;
            scrollToElementWithOffset(panel.querySelector('summary') || panel, { extra: 10, behavior });
        };
        requestAnimationFrame(() => {
            requestAnimationFrame(scrollToPanel);
            setTimeout(scrollToPanel, 120);
            setTimeout(scrollToPanel, 350);
        });
    }

    function scrollToAddPanel() {
        const panel = document.getElementById('ar-add-panel');
        if (!panel || panel.classList.contains('hidden')) return;
        const target = panel.querySelector('.ar-add-panel-header')
            || panel.querySelector('.ar-add-panel-title')
            || panel;
        const scrollToPanel = () => scrollToElementWithOffset(target, { extra: 10 });
        requestAnimationFrame(() => {
            requestAnimationFrame(scrollToPanel);
            setTimeout(scrollToPanel, 120);
            setTimeout(scrollToPanel, 350);
        });
    }

    function collapseOpenStudentPanels(root) {
        if (!root) return;
        root.querySelectorAll('.student-record-panel[open]').forEach((panel) => {
            panel.removeAttribute('open');
            if (panel.dataset.studentId) {
                resetStudentYearTab(panel.dataset.studentId);
            }
        });
    }

    function collapseStudentPanels() {
        closeAddPanel();
        const root = document.getElementById('academic-records-root');
        collapseOpenStudentPanels(root);
        setFocusStudentId(null);
    }

    async function focusStudentPanel(studentId) {
        if (!studentId) return;

        const root = document.getElementById('academic-records-root');
        if (!root) return;

        closeAddPanel();
        collapseOpenStudentPanels(root);

        const panel = document.getElementById(`student-panel-${studentId}`)
            || root.querySelector(`.student-record-panel[data-student-id="${studentId}"]`);
        if (!panel) return;

        root.querySelectorAll('.student-record-panel[open]').forEach((other) => {
            if (other !== panel) other.removeAttribute('open');
        });
        panel.setAttribute('open', '');

        const container = getStudentTabsContainer(studentId);
        const yearId = container?.dataset.arActiveYear || container?.dataset.arDefaultYear;
        if (yearId) await ensureYearPanelLoaded(studentId, yearId);
        void hydrateHeaderCreditsForStudent(studentId);
        scrollToStudentPanel(studentId);
    }

    function resetAddPanelForms(root) {
        root = root || document.getElementById('academic-records-root');
        if (!root) return;

        root.querySelector('#add-student-form')?.reset();
        root.querySelector('#add-prior-form')?.reset();
        setAddPanelMode(ADD_MODE_STUDENT);

        ['add-student-status', 'add-prior-status'].forEach((id) => {
            const el = root.querySelector(`#${id}`);
            if (!el) return;
            el.classList.add('hidden');
            el.textContent = '';
        });

        const studentBtn = root.querySelector('#add-student-submit-btn');
        const priorBtn = root.querySelector('#add-prior-submit-btn');
        if (studentBtn && !isAddingStudent) {
            studentBtn.disabled = false;
            studentBtn.textContent = 'Add student';
        }
        if (priorBtn) {
            priorBtn.disabled = false;
            priorBtn.textContent = 'Add prior year';
        }
    }

    function buildBackToStudentTopBar(studentId) {
        return `
            <div class="ar-accordion-closebar ar-accordion-closebar--bottom">
                <button type="button" class="ar-accordion-close-btn ar-back-to-top-btn" data-ar-back-to-student-top="${studentId}">
                    <span class="ar-accordion-close-icon" aria-hidden="true">↑</span>
                    Back to top
                </button>
            </div>
        `;
    }

    function buildTranscriptUploadSectionHtml(yearRecord, options = {}) {
        const { readonly = false } = options;
        if (yearRecord.entry_type !== 'backfill' || !isHighSchoolGrade(yearRecord.grade_level)) {
            return '';
        }

        const hasFile = Boolean(yearRecord.transcript_storage_path);
        const uploadedAt = yearRecord.transcript_uploaded_at
            ? new Date(yearRecord.transcript_uploaded_at).toLocaleDateString()
            : '';
        const fileLabel = yearRecord.transcript_file_name || 'Uploaded transcript';

        if (readonly) {
            if (!hasFile) {
                return `
                    <div class="ar-supplemental-card ar-accent-transcript ar-transcript-upload ar-transcript-upload--readonly ar-transcript-upload--empty">
                        ${buildSupplementalCardHeader('Optional', 'Official transcript photo')}
                        <p class="ar-supplemental-muted">No official transcript photo on file.</p>
                    </div>
                `;
            }
            return `
                <div class="ar-supplemental-card ar-accent-transcript-filed ar-transcript-upload ar-transcript-upload--readonly" data-ar-transcript="${yearRecord.id}">
                    ${buildSupplementalCardHeader('On file', 'Official transcript photo')}
                    <p class="ar-transcript-file-meta">${escapeHtml(fileLabel)}${uploadedAt ? ` · ${escapeHtml(uploadedAt)}` : ''}</p>
                    <button type="button"
                            class="ar-supplemental-btn ar-supplemental-btn--secondary"
                            data-ar-transcript-view="${yearRecord.id}"
                            data-transcript-path="${escapeHtml(yearRecord.transcript_storage_path)}">View transcript</button>
                </div>
            `;
        }

        const canUpload = !yearRecord.year_locked;
        return `
            <div class="ar-supplemental-card ar-accent-transcript ar-transcript-upload" data-ar-transcript="${yearRecord.id}">
                ${buildSupplementalCardHeader('Optional', 'Official transcript photo')}
                <p class="ar-supplemental-lead">Upload a photo or PDF of the official transcript for this prior year if you have one. You still need to complete the report above even if you upload a picture.</p>
                ${hasFile ? `
                    <div class="ar-transcript-file-block">
                        <p class="ar-transcript-file-meta">${escapeHtml(fileLabel)} on file${uploadedAt ? ` · uploaded ${escapeHtml(uploadedAt)}` : ''}</p>
                        <button type="button"
                                class="ar-transcript-file-link"
                                data-ar-transcript-view="${yearRecord.id}"
                                data-transcript-path="${escapeHtml(yearRecord.transcript_storage_path)}">View uploaded transcript</button>
                    </div>
                ` : ''}
                ${canUpload ? `
                    <div class="ar-transcript-upload-controls">
                        <input type="file"
                               accept="image/*,.pdf,application/pdf"
                               class="form-input ar-transcript-file-input"
                               data-ar-transcript-input="${yearRecord.id}">
                        <div class="ar-transcript-upload-actions">
                            <button type="button"
                                    class="ar-supplemental-btn ar-supplemental-btn--secondary"
                                    data-ar-transcript-upload="${yearRecord.id}">Upload</button>
                            <span class="ar-transcript-upload-status hidden" data-ar-transcript-status="${yearRecord.id}"></span>
                        </div>
                    </div>
                ` : '<p class="ar-supplemental-muted">Transcript upload is locked after this prior year is submitted.</p>'}
            </div>
        `;
    }

    function isProgressReportExportable(yearRecord, options = {}) {
        if (!yearRecord || options.readonly || options.admin) return false;
        return isYearRecordStable(yearRecord);
    }

    function buildProgressReportExportPanelHtml(yearRecordId) {
        return `
            <div class="ar-supplemental-card ar-accent-export ar-export-panel mt-4">
                <p class="ar-supplemental-muted text-sm mb-3">This report is complete. Download a PDF copy for your records.</p>
                <button type="button"
                        class="ar-supplemental-btn ar-supplemental-btn--primary ar-export-pdf-btn"
                        data-ar-export-pdf="${escapeHtml(yearRecordId)}"
                        onclick="window.AcademicRecords.exportProgressReportPdf('${escapeJsString(yearRecordId)}', this)">
                    Download PDF
                </button>
            </div>
        `;
    }

    function sanitizeFilenamePart(value) {
        return String(value || '')
            .replace(/[^\w\s-]/g, '')
            .trim()
            .replace(/\s+/g, '-');
    }

    function buildCourseTypeLabelMap() {
        return TRANSCRIPT_COURSE_TYPES.reduce((map, type) => {
            map[type] = courseTypeMeta(type).label;
            return map;
        }, {});
    }

    function buildProgressReportSignatures(yearRecord) {
        const signatures = [];
        if (yearRecord.entry_type === 'backfill') {
            signatures.push({
                label: 'Prior year submitted',
                name: yearRecord.year_ack_name || '—',
                date: yearRecord.year_submitted_at,
            });
            return signatures;
        }

        if (yearRecord.semester_1_locked) {
            signatures.push({
                label: 'Semester 1',
                name: yearRecord.semester_1_ack_name || '—',
                date: yearRecord.semester_1_submitted_at,
            });
        }
        if (yearRecord.semester_2_locked) {
            signatures.push({
                label: 'Semester 2 & Final',
                name: yearRecord.semester_2_ack_name || '—',
                date: yearRecord.semester_2_submitted_at,
            });
        }
        return signatures;
    }

    function buildProgressReportExportPayload(yearRecord, entries, student, cumulativeCredits) {
        const isHs = isHighSchoolGrade(yearRecord.grade_level);
        const s1Display = yearRecord.semester_1_attendance_days;
        const s2Display = yearRecord.semester_2_attendance_days;
        const s1Days = parseAttendanceDays(s1Display);
        const s2Days = parseAttendanceDays(s2Display);
        const hasAttendance = s1Days !== null || s2Days !== null;

        const courses = (entries || []).map((entry) => {
            const meta = courseTypeMeta(entry.course_type);
            const finalGrade = getEffectiveFinal(entry, yearRecord.grade_level);
            return {
                name: (entry.course_name || '').trim() || meta.placeholder,
                typeLabel: meta.label,
                sem1: String(entry.semester_1_grade || '').trim() || '—',
                sem2: String(entry.semester_2_grade || '').trim() || '—',
                final: finalGrade || '—',
            };
        });

        const studentName = studentDisplayName(student);
        const filename = `Progress-Report-${sanitizeFilenamePart(studentName) || 'Student'}-${sanitizeFilenamePart(yearRecord.school_year) || 'Year'}.pdf`;

        return {
            studentName,
            schoolYear: yearRecord.school_year,
            gradeLabel: formatGradeLabel(yearRecord.grade_level),
            reportLabel: yearRecord.entry_type === 'backfill' ? 'Prior Year Record' : 'Progress Report',
            statusLabel: 'Complete',
            isHighSchool: isHs,
            attendance: {
                semester1: s1Display === '' || s1Display == null ? '—' : String(s1Display),
                semester2: s2Display === '' || s2Display == null ? '—' : String(s2Display),
                total: hasAttendance ? String((s1Days ?? 0) + (s2Days ?? 0)) : '—',
            },
            courses,
            yearCredits: isHs ? summarizeCredits(entries, yearRecord.grade_level, true) : null,
            cumulativeCredits: isHs ? cumulativeCredits : null,
            creditRequirements: AL_GRAD_CREDIT_REQUIREMENTS,
            courseTypeLabels: buildCourseTypeLabelMap(),
            creditTypeOrder: TRANSCRIPT_COURSE_TYPES,
            signatures: buildProgressReportSignatures(yearRecord),
            filename,
        };
    }

    async function resolveEntriesByYearForStudent(studentId) {
        const years = await fetchSchoolYearsForStudent(studentId);
        const entriesByYear = { ...(recordsLoadContext?.entriesByYearId || {}) };
        const missingYearIds = getCompletedHighSchoolYears(years)
            .map((year) => year.id)
            .filter((yearId) => !Array.isArray(entriesByYear[yearId]));

        if (missingYearIds.length) {
            const fetched = await fetchGradeEntriesForYearRecords(missingYearIds);
            Object.assign(entriesByYear, fetched);
        }

        return { years, entriesByYear };
    }

    async function exportProgressReportPdf(yearRecordId, triggerEl) {
        if (!yearRecordId) return;

        const originalLabel = triggerEl?.textContent || 'Download PDF';
        try {
            if (triggerEl) {
                triggerEl.disabled = true;
                triggerEl.textContent = 'Preparing PDF…';
            }

            if (!window.ProgressReportPdf?.generateAndDownload) {
                throw new Error('PDF export module is not loaded. Please refresh the page and try again.');
            }

            const yearRecord = await fetchSchoolYearRecord(yearRecordId);
            if (!isYearRecordStable(yearRecord)) {
                throw new Error('This report is not finalized yet. Complete and submit all semesters first.');
            }

            const client = await getClient();
            const { data: student, error: studentError } = await client
                .from('students')
                .select('*')
                .eq('id', yearRecord.student_id)
                .single();
            if (studentError || !student) {
                throw new Error('Could not load student information for this report.');
            }

            const entries = await fetchGradeEntries(yearRecordId);
            let cumulativeCredits = null;
            if (isHighSchoolGrade(yearRecord.grade_level)) {
                const { years, entriesByYear } = await resolveEntriesByYearForStudent(yearRecord.student_id);
                cumulativeCredits = summarizeCumulativeCreditsFromData(years, entriesByYear);
            }

            const payload = buildProgressReportExportPayload(yearRecord, entries, student, cumulativeCredits);
            await window.ProgressReportPdf.generateAndDownload(payload);
        } catch (err) {
            await window.showAppAlert?.(err.message || String(err));
        } finally {
            if (triggerEl) {
                triggerEl.disabled = false;
                triggerEl.textContent = originalLabel;
            }
        }
    }

    function buildSchoolYearDetailHtml(yearRecord, entries, student, options = {}) {
        const { readonly = false, admin = false } = options;
        rememberYearEntries(yearRecord?.id, entries);
        const statusLabel = getYearStatusLabel(yearRecord);
        const reportLabel = yearRecord.entry_type === 'backfill' ? 'prior year record' : 'progress report';
        const isLocked = yearRecord.entry_type === 'backfill'
            ? Boolean(yearRecord.year_locked)
            : (isYearFinalized(yearRecord)
                || isSemester1LockedEffective(yearRecord)
                || (isSemester2Submitted(yearRecord) && !canEditSemester(yearRecord, '2')));
        const exportHtml = isProgressReportExportable(yearRecord, options)
            ? buildProgressReportExportPanelHtml(yearRecord.id)
            : '';

        let actionsHtml = '';
        if (!readonly) {
            actionsHtml = yearRecord.entry_type === 'backfill'
                ? renderBackfillActions(yearRecord)
                : renderSemesterActions(yearRecord, entries, student);
        } else if (admin && isLocked) {
            const name = escapeJsString(studentDisplayName(student));
            const schoolYear = escapeJsString(yearRecord.school_year);
            actionsHtml = `
                <div class="ar-supplemental-card ar-accent-admin ar-admin-panel">
                    ${buildSupplementalCardHeader('Staff', 'Record status')}
                    <p class="ar-supplemental-muted">Locked — reopen to let the family edit.</p>
                    <button type="button" class="ar-supplemental-btn ar-supplemental-btn--secondary ar-admin-reopen-btn"
                            onclick="adminReopenSchoolYear('${yearRecord.id}', '${name}', '${schoolYear}')">Reopen</button>
                </div>
            `;
        } else if (admin) {
            actionsHtml = buildSupplementalStatusCard('In progress — family can still edit.', {
                eyebrow: 'Staff',
                title: 'Record status',
                complete: false,
            });
        }

        const hsSupplemental = isHighSchoolGrade(yearRecord.grade_level)
            ? `${buildCreditsSummaryHtml(yearRecord, entries, yearRecord.grade_level, student.id)}${buildTranscriptUploadSectionHtml(yearRecord, { readonly })}`
            : buildTranscriptUploadSectionHtml(yearRecord, { readonly });

        return `
            <div class="ar-year-detail-intro mb-4 pb-3 border-b border-slate-100">
                <p class="text-sm font-semibold text-navy">${escapeHtml(yearRecord.school_year)} ${reportLabel}</p>
                <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(formatGradeLabel(yearRecord.grade_level))} · ${escapeHtml(statusLabel)}</p>
            </div>
            <div class="ar-year-cards" data-ar-scroll-anchor="${yearRecord.id}">
                ${buildAttendanceHtml(yearRecord, { readonly })}
                ${buildGradeTableHtml(yearRecord, entries, { readonly, student })}
                ${hsSupplemental}
                ${actionsHtml}
                ${exportHtml}
            </div>
            ${buildBackToStudentTopBar(student.id)}
        `;
    }

    function bindBackToStudentTop(root) {
        if (!root) return;

        root.querySelectorAll('[data-ar-back-to-student-top]').forEach((button) => {
            if (button.dataset.arBackToStudentTopBound === '1') return;
            button.dataset.arBackToStudentTopBound = '1';
            button.addEventListener('click', (event) => {
                event.preventDefault();
                scrollToStudentTop(button.dataset.arBackToStudentTop);
            });
        });
    }

    function buildExpandStateForStudent(studentId, yearRecordId) {
        const root = document.getElementById('academic-records-root');
        const expandState = root?.querySelector('.student-record-panel')
            ? captureExpandState(root)
            : { studentIds: [], studentYearTabs: {}, addStudentOpen: false, addPanelMode: ADD_MODE_STUDENT };

        if (!expandState.studentIds.includes(studentId)) {
            expandState.studentIds.push(studentId);
        }
        if (yearRecordId) {
            expandState.studentYearTabs = {
                ...(expandState.studentYearTabs || {}),
                [studentId]: yearRecordId,
            };
        }
        return expandState;
    }

    function isAddPanelOpen(panel) {
        return Boolean(panel && !panel.classList.contains('hidden'));
    }

    function closeAddPanel() {
        const panel = document.getElementById('ar-add-panel');
        const trigger = document.querySelector('.ar-add-trigger');
        const root = document.getElementById('academic-records-root');
        if (panel) panel.classList.add('hidden');
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
        resetAddPanelForms(root);
    }

    function dismissAddPanel() {
        closeAddPanel();
    }

    function toggleAddPanel(forceOpen) {
        const panel = document.getElementById('ar-add-panel');
        const trigger = document.querySelector('.ar-add-trigger');
        const root = document.getElementById('academic-records-root');
        if (!panel) return;

        const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : panel.classList.contains('hidden');
        if (shouldOpen) {
            collapseOpenStudentPanels(root);
            panel.classList.remove('hidden');
            trigger?.setAttribute('aria-expanded', 'true');
            scrollToAddPanel();
        } else {
            panel.classList.add('hidden');
            trigger?.setAttribute('aria-expanded', 'false');
            resetAddPanelForms(root);
        }
    }

    function setAddPanelMode(mode) {
        const root = document.getElementById('academic-records-root');
        if (!root) return;

        const studentForm = root.querySelector('#ar-add-student-form-wrap');
        const priorForm = root.querySelector('#ar-add-prior-form-wrap');
        root.querySelectorAll('[data-ar-add-mode]').forEach((button) => {
            const isActive = button.dataset.arAddMode === mode;
            button.classList.toggle('is-active', isActive);
            button.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
        studentForm?.classList.toggle('hidden', mode !== ADD_MODE_STUDENT);
        priorForm?.classList.toggle('hidden', mode !== ADD_MODE_PRIOR);

        const panel = root.querySelector('#ar-add-panel');
        if (panel) panel.dataset.arAddMode = mode;
    }

    function bindAddPanelControls(root) {
        if (!root) return;

        const panel = root.querySelector('#ar-add-panel');
        const trigger = root.querySelector('.ar-add-trigger');
        if (panel && trigger) {
            trigger.setAttribute('aria-expanded', isAddPanelOpen(panel) ? 'true' : 'false');
        }
    }

    function bindAcademicRecordsDelegation() {
        const root = document.getElementById('academic-records-root');
        if (!root || root.dataset.arDelegationBound === '1') return;
        root.dataset.arDelegationBound = '1';

        root.addEventListener('click', (event) => {
            if (event.target.closest('.ar-add-trigger')) {
                event.preventDefault();
                toggleAddPanel();
                return;
            }

            if (event.target.closest('[data-ar-add-close]')) {
                event.preventDefault();
                closeAddPanel();
                return;
            }

            const modeBtn = event.target.closest('[data-ar-add-mode]');
            if (modeBtn) {
                event.preventDefault();
                setAddPanelMode(modeBtn.dataset.arAddMode);
            }
        });
    }

    function attachScrollAfterStudentOpen(panel) {
        if (!panel) return;

        const scrollAfterOpen = () => {
            panel.removeEventListener('toggle', scrollAfterOpen);
            if (!panel.open) return;
            requestAnimationFrame(() => {
                scrollToElementWithOffset(panel.querySelector('summary') || panel, { extra: 10 });
            });
        };
        panel.addEventListener('toggle', scrollAfterOpen);
    }

    function bindStudentPanelBehavior(root) {
        if (!root) return;

        root.querySelectorAll('[data-ar-student-open]').forEach((button) => {
            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                const panel = button.closest('.student-record-panel');
                if (!panel || panel.hasAttribute('open')) return;

                closeAddPanel();
                root.querySelectorAll('.student-record-panel[open]').forEach((other) => {
                    if (other !== panel) other.removeAttribute('open');
                });
                attachScrollAfterStudentOpen(panel);
                panel.setAttribute('open', '');
            });
        });

        root.querySelectorAll('[data-ar-student-close]').forEach((button) => {
            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                const panel = button.closest('.student-record-panel');
                if (!panel) return;
                panel.removeAttribute('open');
                if (panel.dataset.studentId) {
                    resetStudentYearTab(panel.dataset.studentId);
                }
            });
        });

        root.querySelectorAll('.student-record-panel').forEach((panel) => {
            const summary = panel.querySelector('summary');
            if (!summary) return;

            summary.addEventListener('click', () => {
                const willOpen = !panel.hasAttribute('open');
                if (!willOpen) return;

                closeAddPanel();

                root.querySelectorAll('.student-record-panel[open]').forEach((other) => {
                    if (other !== panel) other.removeAttribute('open');
                });

                attachScrollAfterStudentOpen(panel);
            });

            panel.addEventListener('toggle', () => {
                if (panel.open && panel.dataset.studentId) {
                    const studentId = panel.dataset.studentId;
                    const container = getStudentTabsContainer(studentId);
                    const yearId = container?.dataset.arActiveYear || container?.dataset.arDefaultYear;
                    if (yearId) void ensureYearPanelLoaded(studentId, yearId);
                    void hydrateHeaderCreditsForStudent(studentId);
                    return;
                }

                if (!panel.open && panel.dataset.studentId) {
                    resetStudentYearTab(panel.dataset.studentId);
                }
            });
        });
    }

    function replaceTranscriptUploadSection(yearRecord, options = {}) {
        const existing = document.querySelector(`[data-ar-transcript="${yearRecord.id}"]`);
        if (!existing) return;

        const wrapper = document.createElement('div');
        wrapper.innerHTML = buildTranscriptUploadSectionHtml(yearRecord, options).trim();
        const replacement = wrapper.firstElementChild;
        if (!replacement) return;

        existing.replaceWith(replacement);
        bindTranscriptHandlers(document.getElementById('academic-records-root'));
    }

    function bindTranscriptHandlers(root) {
        if (!root) return;

        root.querySelectorAll('[data-ar-transcript-upload]').forEach((button) => {
            if (button.dataset.arTranscriptUploadBound === '1') return;
            button.dataset.arTranscriptUploadBound = '1';
            button.addEventListener('click', () => {
                handleTranscriptUpload(button.dataset.arTranscriptUpload);
            });
        });

        root.querySelectorAll('[data-ar-transcript-view]').forEach((button) => {
            if (button.dataset.arTranscriptViewBound === '1') return;
            button.dataset.arTranscriptViewBound = '1';
            button.addEventListener('click', () => {
                openTranscriptFile(button.dataset.transcriptPath);
            });
        });
    }

    async function openTranscriptFile(storagePath) {
        if (!storagePath) {
            await window.showAppAlert?.('No transcript file found.');
            return;
        }
        try {
            const client = await getClient();
            if (!client) throw new Error('Storage is not available.');
            const { data, error } = await client.storage
                .from('Family-Documents')
                .createSignedUrl(storagePath, 3600);
            if (error) throw error;
            if (!data?.signedUrl) throw new Error('Could not open transcript file.');
            window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
        } catch (err) {
            await window.showAppAlert?.(err.message || String(err));
        }
    }

    async function handleTranscriptUpload(yearRecordId) {
        const input = document.querySelector(`[data-ar-transcript-input="${yearRecordId}"]`);
        const statusEl = document.querySelector(`[data-ar-transcript-status="${yearRecordId}"]`);
        const file = input?.files?.[0];

        if (!file) {
            await window.showAppAlert?.('Please choose a transcript photo or PDF first.');
            return;
        }

        const allowed = file.type.startsWith('image/') || file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        if (!allowed) {
            await window.showAppAlert?.('Please upload an image or PDF file.');
            return;
        }

        try {
            const user = await getCurrentUser();
            if (!user) throw new Error('You must be logged in.');

            const yearRecord = await fetchSchoolYearRecord(yearRecordId);
            if (yearRecord.entry_type !== 'backfill' || !isHighSchoolGrade(yearRecord.grade_level)) {
                throw new Error('Transcript upload is only available for high school prior years.');
            }
            if (yearRecord.year_locked) {
                throw new Error('This prior year is locked. Contact the school office to upload a transcript.');
            }

            if (statusEl) {
                statusEl.textContent = 'Uploading...';
                statusEl.classList.remove('hidden');
            }

            const storagePath = buildTranscriptStoragePath(user.id, yearRecordId, file.name);
            const client = await getClient();
            const { error: uploadError } = await client.storage
                .from('Family-Documents')
                .upload(storagePath, file, {
                    upsert: true,
                    contentType: file.type || 'application/octet-stream',
                });
            if (uploadError) throw uploadError;

            const { error: updateError } = await client
                .from('student_school_years')
                .update({
                    transcript_storage_path: storagePath,
                    transcript_uploaded_at: new Date().toISOString(),
                    transcript_file_name: file.name,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', yearRecordId);
            if (updateError) throw updateError;

            const uploadedAt = new Date().toISOString();
            replaceTranscriptUploadSection({
                ...yearRecord,
                transcript_storage_path: storagePath,
                transcript_uploaded_at: uploadedAt,
                transcript_file_name: file.name,
            });

            const refreshedStatus = document.querySelector(`[data-ar-transcript-status="${yearRecordId}"]`);
            if (refreshedStatus) {
                refreshedStatus.textContent = 'Uploaded!';
                refreshedStatus.classList.remove('hidden', 'text-slate-500');
                refreshedStatus.classList.add('text-emerald-700');
            }
        } catch (err) {
            await window.showAppAlert?.(err.message || String(err));
            const errorStatus = document.querySelector(`[data-ar-transcript-status="${yearRecordId}"]`);
            if (errorStatus) {
                errorStatus.classList.add('hidden');
                errorStatus.textContent = '';
            }
        }
    }

    function bindAddFormHandlers(root) {
        if (!root) return;

        const studentForm = root.querySelector('#add-student-form');
        const priorForm = root.querySelector('#add-prior-form');
        const studentBtn = root.querySelector('#add-student-submit-btn');
        const priorBtn = root.querySelector('#add-prior-submit-btn');

        if (studentBtn && studentForm) {
            studentBtn.addEventListener('click', (event) => {
                event.preventDefault();
                if (!studentForm.reportValidity()) return;
                handleAddStudent({ preventDefault: () => {}, target: studentForm, currentTarget: studentForm });
            });
        }

        if (priorBtn && priorForm) {
            priorBtn.addEventListener('click', (event) => {
                event.preventDefault();
                if (!priorForm.reportValidity()) return;
                handleAddBackfill({ preventDefault: () => {}, target: priorForm, currentTarget: priorForm });
            });
        }

        studentForm?.addEventListener('submit', (event) => {
            event.preventDefault();
            if (!studentForm.reportValidity()) return;
            handleAddStudent(event);
        });

        priorForm?.addEventListener('submit', (event) => {
            event.preventDefault();
            if (!priorForm.reportValidity()) return;
            handleAddBackfill(event);
        });
    }

    function buildPriorYearsStatusHtml(student) {
        if (!isHighSchoolGrade(student.current_grade_level)) return '';

        if (student.prior_years_status === 'complete') {
            return '<span class="text-xs text-emerald-700">Prior years complete</span>';
        }
        if (student.prior_years_status === 'not_applicable') {
            return '<span class="text-xs text-slate-500">No prior years needed</span>';
        }
        return '<span class="text-xs text-amber-700">Add each prior school year using + Add above</span>';
    }

    function buildPriorYearsStatusStripHtml(student) {
        const statusHtml = buildPriorYearsStatusHtml(student);
        if (!statusHtml.trim()) return '';
        return `<div class="ar-prior-years-status mt-3 pt-3 border-t border-slate-100">${statusHtml}</div>`;
    }



    function bindAttendanceEvents(root) {
        if (!root) return;

        root.querySelectorAll('[data-ar-attendance]').forEach((panel) => {
            const s1Input = panel.querySelector('[data-field="semester_1_attendance_days"]');
            const s2Input = panel.querySelector('[data-field="semester_2_attendance_days"]');
            const totalInput = panel.querySelector('[data-field="attendance_total"]');

            const updateTotal = () => {
                const total = (parseAttendanceDays(s1Input?.value) ?? 0) + (parseAttendanceDays(s2Input?.value) ?? 0);
                const hasAny = parseAttendanceDays(s1Input?.value) !== null || parseAttendanceDays(s2Input?.value) !== null;
                if (totalInput) totalInput.value = hasAny ? String(total) : '';
            };

            s1Input?.addEventListener('input', updateTotal);
            s2Input?.addEventListener('input', updateTotal);
            updateTotal();
        });
    }

    function isHighSchoolGrade(level) {
        return HIGH_SCHOOL_GRADES.has(String(level || '').trim());
    }

    function resolveGradeLevel(yearRecord, student) {
        return String(yearRecord?.grade_level || student?.current_grade_level || '').trim();
    }

    function isHighSchoolYearRecord(yearRecord, student) {
        return isHighSchoolGrade(resolveGradeLevel(yearRecord, student));
    }

    function schoolYearEndDate(schoolYear) {
        const endYear = parseInt(String(schoolYear).split('-')[1], 10);
        if (!Number.isFinite(endYear)) return null;
        return new Date(`${endYear}-05-31T23:59:59`);
    }

    function isSchoolYearClosed(schoolYear) {
        const end = schoolYearEndDate(schoolYear);
        if (!end) return false;
        return Date.now() > end.getTime();
    }

    function currentSchoolYear(date = new Date()) {
        const month = date.getMonth() + 1;
        const year = date.getFullYear();
        let schoolYear;
        if (month >= 7) {
            schoolYear = `${year}-${year + 1}`;
        } else if (month <= 5) {
            schoolYear = `${year - 1}-${year}`;
        } else {
            // June: new enrollments and progress reports use the upcoming school year (Jul–May).
            schoolYear = `${year}-${year + 1}`;
        }

        // Safety net: after May 31 the labeled year is closed (e.g. cached old JS still returning 2025-2026 in June).
        if (isSchoolYearClosed(schoolYear)) {
            const endYear = parseInt(String(schoolYear).split('-')[1], 10);
            if (Number.isFinite(endYear)) {
                schoolYear = `${endYear}-${endYear + 1}`;
            }
        }

        return schoolYear;
    }

    function priorSchoolYears(count = 5, fromYear = currentSchoolYear()) {
        const start = parseInt(String(fromYear).split('-')[0], 10);
        const years = [];
        for (let i = 1; i <= count; i += 1) {
            const y = start - i;
            years.push(`${y}-${y + 1}`);
        }
        return years;
    }

    function isSeniorGrade(gradeLevel) {
        return String(gradeLevel || '').trim() === '12';
    }

    function semester2DueDate(schoolYear, gradeLevel) {
        const end = parseInt(String(schoolYear).split('-')[1], 10);
        if (!Number.isFinite(end)) return 'May 31';
        return isSeniorGrade(gradeLevel) ? `May 15, ${end}` : `May 31, ${end}`;
    }

    function todayIsoDate() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function defaultProgressDueDates(schoolYear, gradeLevel = '') {
        const start = parseInt(String(schoolYear).split('-')[0], 10);
        const end = start + 1;
        return {
            due_date_1: `${start}-12-31`,
            due_date_2: `${end}-05-${isSeniorGrade(gradeLevel) ? '15' : '31'}`,
            visible_from_1: `${start}-12-01`,
            visible_from_2: `${end}-05-01`,
        };
    }

    function getProgressReportActivePhase(yearRecord, task, referenceDate = todayIsoDate()) {
        const vis1 = task?.visible_from_1;
        const vis2 = task?.visible_from_2;

        if (!isSemester1LockedEffective(yearRecord) && vis1 && referenceDate >= vis1) {
            return '1';
        }
        if (isSemester1LockedEffective(yearRecord) && !isYearFinalized(yearRecord) && vis2 && referenceDate >= vis2) {
            return '2';
        }
        return null;
    }

    function isProgressReportTaskVisible(task, yearRecord, referenceDate = todayIsoDate()) {
        return getProgressReportActivePhase(yearRecord, task, referenceDate) !== null;
    }

    function studentDisplayName(student) {
        return [student.first_name, student.last_name].filter(Boolean).join(' ').trim();
    }

    function normalizeStudentName(firstName, lastName) {
        return [firstName, lastName]
            .map((part) => String(part || '').trim().toLowerCase())
            .filter(Boolean)
            .join(' ');
    }

    function getFocusStudentId() {
        return sessionStorage.getItem('ar_focus_student') || null;
    }

    function setFocusStudentId(studentId) {
        if (studentId) {
            sessionStorage.setItem('ar_focus_student', studentId);
        } else {
            sessionStorage.removeItem('ar_focus_student');
        }
    }

    let isAddingStudent = false;
    let recordsLoadContext = null;
    let lastAcademicRecordsUserId = null;

    const AR_CACHE_VERSION = 3;
    const AR_CACHE_LS_PREFIX = 'ar_cache_v3_';
    const AR_CACHE_SS_PREFIX = 'ar_session_cache_v3_';

    function buildCatalogFingerprint(students, yearsByStudent) {
        const studentPart = (students || [])
            .map((student) => [
                student.id,
                student.first_name || '',
                student.last_name || '',
                student.current_grade_level || '',
                student.prior_years_status || '',
                student.active === false ? '0' : '1',
            ].join(':'))
            .sort()
            .join(';');
        const yearPart = Object.entries(yearsByStudent || {})
            .flatMap(([, years]) => (years || []).map((year) => `${year.id}:${buildYearFingerprint(year)}`))
            .sort()
            .join(';');
        return `${studentPart}|${yearPart}`;
    }

    function catalogFingerprintsMatch(cachedFingerprint, students, yearsByStudent) {
        if (!cachedFingerprint) return false;
        return cachedFingerprint === buildCatalogFingerprint(students, yearsByStudent);
    }

    function buildYearFingerprint(yearRecord) {
        if (!yearRecord) return '';
        return [
            yearRecord.updated_at || '',
            yearRecord.semester_1_locked ? '1' : '0',
            yearRecord.semester_2_locked ? '1' : '0',
            yearRecord.year_locked ? '1' : '0',
            yearRecord.semester_1_submitted_at || '',
            yearRecord.semester_2_submitted_at || '',
            yearRecord.year_submitted_at || '',
            yearRecord.grade_level || '',
        ].join('|');
    }

    function isYearRecordStable(yearRecord) {
        if (!yearRecord) return false;
        if (yearRecord.entry_type === 'backfill' && yearRecord.year_locked) return true;
        return Boolean(yearRecord.semester_2_locked);
    }

    function loadPersistentArCache(userId) {
        if (!userId) return null;
        try {
            const raw = localStorage.getItem(`${AR_CACHE_LS_PREFIX}${userId}`);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            return parsed?.version === AR_CACHE_VERSION ? parsed : null;
        } catch (err) {
            return null;
        }
    }

    function savePersistentArCache(userId, payload) {
        if (!userId) return;
        try {
            const existing = loadPersistentArCache(userId);
            const mergedEntries = {
                ...(existing?.entriesByYearId || {}),
                ...(payload.entriesByYearId || {}),
            };
            const mergedFingerprints = {
                ...(existing?.yearFingerprints || {}),
                ...(payload.yearFingerprints || {}),
            };

            localStorage.setItem(`${AR_CACHE_LS_PREFIX}${userId}`, JSON.stringify({
                version: AR_CACHE_VERSION,
                savedAt: Date.now(),
                userId,
                students: payload.students || existing?.students || [],
                yearsByStudent: payload.yearsByStudent || existing?.yearsByStudent || {},
                entriesByYearId: mergedEntries,
                yearFingerprints: mergedFingerprints,
                catalogFingerprint: payload.catalogFingerprint || existing?.catalogFingerprint || null,
            }));
        } catch (err) {
            console.warn('[Academic Records] Could not save persistent cache:', err.message || err);
            try {
                const stableOnly = {};
                const stableFingerprints = {};
                Object.entries(payload.entriesByYearId || {}).forEach(([yearId, entries]) => {
                    const yearRecord = Object.values(payload.yearsByStudent || {})
                        .flat()
                        .find((record) => record.id === yearId);
                    if (yearRecord && isYearRecordStable(yearRecord)) {
                        stableOnly[yearId] = entries;
                        stableFingerprints[yearId] = buildYearFingerprint(yearRecord);
                    }
                });
                if (Object.keys(stableOnly).length) {
                    localStorage.setItem(`${AR_CACHE_LS_PREFIX}${userId}`, JSON.stringify({
                        version: AR_CACHE_VERSION,
                        savedAt: Date.now(),
                        userId,
                        students: payload.students || [],
                        yearsByStudent: payload.yearsByStudent || {},
                        entriesByYearId: stableOnly,
                        yearFingerprints: stableFingerprints,
                        catalogFingerprint: payload.catalogFingerprint || null,
                    }));
                }
            } catch (retryErr) {
                console.warn('[Academic Records] Persistent cache fallback failed:', retryErr.message || retryErr);
            }
        }
    }

    function loadSessionArCache(userId) {
        if (!userId) return null;
        try {
            const raw = sessionStorage.getItem(`${AR_CACHE_SS_PREFIX}${userId}`);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            return parsed?.version === AR_CACHE_VERSION ? parsed : null;
        } catch (err) {
            return null;
        }
    }

    function saveSessionArCache(userId, payload) {
        if (!userId) return;
        try {
            sessionStorage.setItem(`${AR_CACHE_SS_PREFIX}${userId}`, JSON.stringify({
                version: AR_CACHE_VERSION,
                savedAt: Date.now(),
                ...payload,
            }));
        } catch (err) {
            console.warn('[Academic Records] Could not save session cache:', err.message || err);
        }
    }

    function clearAcademicRecordsCache(userId, options = {}) {
        const clearPersistent = Boolean(options.persistent);
        if (userId) {
            sessionStorage.removeItem(`${AR_CACHE_SS_PREFIX}${userId}`);
            if (clearPersistent) {
                localStorage.removeItem(`${AR_CACHE_LS_PREFIX}${userId}`);
            }
        }
        lastAcademicRecordsUserId = null;
        recordsLoadContext = null;
    }

    function resolveCachedEntriesForYears(yearRecordsById, userId, options = {}) {
        const persistentCache = options.force ? null : loadPersistentArCache(userId);
        const sessionCache = options.force ? null : loadSessionArCache(userId);

        const mergedEntries = {
            ...(persistentCache?.entriesByYearId || {}),
            ...(sessionCache?.entriesByYearId || {}),
        };
        const mergedFingerprints = {
            ...(persistentCache?.yearFingerprints || {}),
            ...(sessionCache?.yearFingerprints || {}),
        };

        const yearIdsNeedingFetch = [];
        Object.values(yearRecordsById).forEach((yearRecord) => {
            const fingerprint = buildYearFingerprint(yearRecord);
            const cachedFingerprint = mergedFingerprints[yearRecord.id];
            const cachedEntries = mergedEntries[yearRecord.id];

            if (Array.isArray(cachedEntries) && cachedFingerprint === fingerprint) {
                return;
            }

            yearIdsNeedingFetch.push(yearRecord.id);
        });

        return {
            mergedEntries,
            mergedFingerprints,
            yearIdsNeedingFetch,
        };
    }

    function persistAcademicRecordsCache(userId, students, yearsByStudent, yearRecordsById, entriesByYearId) {
        if (!userId) return;

        const yearFingerprints = {};
        Object.values(yearRecordsById).forEach((yearRecord) => {
            if (entriesByYearId[yearRecord.id]) {
                yearFingerprints[yearRecord.id] = buildYearFingerprint(yearRecord);
            }
        });

        savePersistentArCache(userId, {
            userId,
            students,
            yearsByStudent,
            entriesByYearId,
            yearFingerprints,
            catalogFingerprint: buildCatalogFingerprint(students, yearsByStudent),
        });

        saveSessionArCache(userId, {
            entriesByYearId,
            yearFingerprints,
        });
    }

    function mountAcademicRecordsDom(root, args) {
        rememberEntriesByYearId(args.entriesByYearId);
        return mountAcademicRecordsDomInner(root, args);
    }

    function mountAcademicRecordsDomInner(root, {
        user,
        students,
        yearsByStudent,
        entriesByYearId,
        expandState,
        focusId,
        openStudentIds,
    }) {
        const backfillYears = priorSchoolYears(5);
        const currentYear = currentSchoolYear();
        const yearRecordsById = {};
        Object.values(yearsByStudent).forEach((years) => {
            years.forEach((record) => {
                yearRecordsById[record.id] = record;
            });
        });

        rememberEntriesByYearId(entriesByYearId);
        recordsLoadContext = {
            studentsById: Object.fromEntries(students.map((student) => [student.id, student])),
            yearsByStudent,
            yearRecordsById,
            entriesByYearId,
        };

        const preloadTargets = [];
        if (expandState?.scrollAnchor && yearRecordsById[expandState.scrollAnchor]) {
            const anchorRecord = yearRecordsById[expandState.scrollAnchor];
            openStudentIds.add(anchorRecord.student_id);
            preloadTargets.push({
                studentId: anchorRecord.student_id,
                yearId: expandState.scrollAnchor,
            });
        }

        let html = buildGradeHelpBanner();
        html += buildAddToolbarHtml(students, backfillYears);
        html += '<div class="space-y-3">';
        const focusYearByStudent = {};

        for (let studentIndex = 0; studentIndex < students.length; studentIndex += 1) {
            const student = students[studentIndex];
            const studentAccent = getStudentAccentClass(studentIndex);
            const years = yearsByStudent[student.id] || [];
            const currentRecord = years.find((y) => y.school_year === currentYear && y.entry_type === 'current');
            const statusLabel = getProgressStatusLabel(currentRecord, student.current_grade_level);
            const isFocused = focusId === student.id;
            const gradeLabel = formatGradeLabel(student.current_grade_level);
            const sortedYears = sortSchoolYearsForDisplay(years, currentYear);

            const creditHeaderHtml = buildHeaderCreditsHtml(
                student,
                years,
                entriesByYearId
            );

            const defaultYearId = currentRecord?.id || sortedYears[0]?.id || null;
            const savedYearTab = expandState?.studentYearTabs?.[student.id] || null;
            const focusYearId = isFocused
                ? (savedYearTab || currentRecord?.id || null)
                : null;
            if (focusYearId) focusYearByStudent[student.id] = focusYearId;
            const activeYearId = focusYearId || savedYearTab || defaultYearId;
            if (openStudentIds.has(student.id) && activeYearId) {
                preloadTargets.push({ studentId: student.id, yearId: activeYearId });
            }

            let yearTabButtonsHtml = '';
            let yearTabPanelsHtml = '';
            if (!sortedYears.length) {
                yearTabPanelsHtml = '<p class="text-sm text-slate-500 py-2">No school year records yet.</p>';
            } else {
                for (const yearRecord of sortedYears) {
                    const isActiveYear = activeYearId === yearRecord.id;
                    yearTabButtonsHtml += buildYearTabButton(student.id, yearRecord, isActiveYear);
                    yearTabPanelsHtml += buildLazyYearTabPanel(student.id, yearRecord.id, isActiveYear);
                }
            }

            const studentYearsHtml = sortedYears.length
                ? buildStudentYearTabsShell(student.id, yearTabButtonsHtml, yearTabPanelsHtml, activeYearId, defaultYearId)
                : yearTabPanelsHtml;

            html += `
                <details class="ar-accordion ar-student-panel ${studentAccent} student-record-panel" id="student-panel-${student.id}" data-student-id="${student.id}" ${isFocused ? 'open' : ''}>
                    ${buildStudentPanelSummary(student, {
                        gradeLabel,
                        statusLabel,
                        creditHeaderHtml,
                        extraClass: 'ar-student-panel-trigger cursor-pointer',
                    })}
                    <div class="ar-accordion-body">
                        <div id="student-content-top-${student.id}" class="ar-student-content-top">
                            ${studentYearsHtml}
                        </div>
                    </div>
                </details>
            `;
        }

        html += '</div>';
        root.innerHTML = html;

        bindAcademicRecordsDelegation();
        bindAddFormHandlers(root);
        bindStudentPanelBehavior(root);
        restoreExpandState(root, expandState);
        bindAccordionControls(root);
        bindAddPanelControls(root);
        lastAcademicRecordsUserId = user.id;
        void hydrateAllHeaderCredits(students);

        return {
            focusYearByStudent,
            preloadTargets,
        };
    }

    async function finishAcademicRecordsMount(root, {
        focusId,
        expandState,
        focusYearByStudent,
        preloadTargets,
    }) {
        const uniquePreloadTargets = [...new Map(preloadTargets.map((target) => [
            `${target.studentId}:${target.yearId}`,
            target,
        ])).values()];
        const preloadPromise = preloadStudentYearPanels(uniquePreloadTargets);
        const needsPreloadBeforeScroll = Boolean(expandState?.scrollAnchor || focusId);
        if (needsPreloadBeforeScroll) {
            await preloadPromise;
        } else {
            void preloadPromise;
        }

        if (focusId) {
            const focusYearId = focusYearByStudent[focusId] || expandState?.studentYearTabs?.[focusId];
            if (focusYearId) showStudentYearTab(focusId, focusYearId);
            closeAddPanel();
            setFocusStudentId(null);
            scrollToStudentPanel(focusId);
        } else if (expandState?.scrollAnchor) {
            restoreScrollAnchor(expandState.scrollAnchor);
        } else if (expandState?.studentIds?.length) {
            const openStudentId = expandState.studentIds[expandState.studentIds.length - 1];
            scrollToStudentPanel(openStudentId);
        }
    }

    function paintAcademicRecordsFromCache(root, user, cache, expandState) {
        if (!cache?.students?.length || !cache?.yearsByStudent) return false;

        const focusId = getFocusStudentId();
        const openStudentIds = new Set();
        if (focusId) openStudentIds.add(focusId);
        (expandState?.studentIds || []).forEach((studentId) => openStudentIds.add(studentId));

        const mountResult = mountAcademicRecordsDom(root, {
            user,
            students: cache.students,
            yearsByStudent: cache.yearsByStudent,
            entriesByYearId: cache.entriesByYearId || {},
            expandState,
            focusId,
            openStudentIds,
        });

        void finishAcademicRecordsMount(root, {
            focusId,
            expandState,
            focusYearByStudent: mountResult.focusYearByStudent,
            preloadTargets: mountResult.preloadTargets,
        });

        return true;
    }

    function getProgressStatusLabel(yearRecord, gradeLevel = '') {
        if (!yearRecord) return 'No current year record';
        if (isYearFinalized(yearRecord)) return `${yearRecord.school_year} complete`;
        const level = gradeLevel || yearRecord.grade_level;
        if (isSemester2Submitted(yearRecord)) return 'Semester 2 submitted — confirm the whole year';
        if (isSemester1LockedEffective(yearRecord)) return `Semester 2 due ${semester2DueDate(yearRecord.school_year, level)}`;
        return 'Semester 1 due Dec 31';
    }

    async function findDuplicateStudent(userId, firstName, lastName) {
        const students = await fetchStudents(userId);
        const key = normalizeStudentName(firstName, lastName);
        return students.find((student) => (
            normalizeStudentName(student.first_name, student.last_name) === key
        )) || null;
    }

    function parseProgressReportStudentId(taskUrl) {
        const url = String(taskUrl || '');
        if (!url.startsWith(PROGRESS_TASK_URL_PREFIX)) return null;
        return url.slice(PROGRESS_TASK_URL_PREFIX.length).trim() || null;
    }

    async function getClient() {
        if (!window.supabaseClient) return null;
        return window.supabaseClient;
    }

    async function getCurrentUser() {
        const client = await getClient();
        if (!client) return null;
        const { data: { user } } = await client.auth.getUser();
        return user;
    }

    async function fetchStudents(userId) {
        return fetchStudentsForFamily(userId);
    }

    async function fetchStudentsForFamily(familyUserId) {
        const client = await getClient();
        if (!client || !familyUserId) return [];
        const { data, error } = await client
            .from('students')
            .select('*')
            .eq('family_user_id', familyUserId)
            .eq('active', true)
            .order('first_name', { ascending: true });
        if (error) throw error;
        return data || [];
    }

    function yearRecordHasProgress(yearRecord, entries) {
        if (!yearRecord) return false;
        if (yearRecord.semester_1_locked || yearRecord.semester_2_locked || yearRecord.year_locked) return true;
        return (entries || []).some((entry) => (
            String(entry.course_name || '').trim()
            || String(entry.semester_1_grade || '').trim()
            || String(entry.semester_2_grade || '').trim()
            || String(entry.final_grade || '').trim()
        ));
    }

    async function reconcileStaleCurrentYearRecords(studentId, activeYear, years) {
        const modified = await reconcileStaleCurrentYearRecordsBatch(
            [{ id: studentId }],
            activeYear,
            { [studentId]: years || await fetchSchoolYearsForStudent(studentId) }
        );
        return modified;
    }

    async function reconcileStaleCurrentYearRecordsBatch(students, activeYear, yearsByStudent) {
        const staleRecords = [];
        students.forEach((student) => {
            (yearsByStudent[student.id] || []).forEach((record) => {
                if (
                    record.entry_type === 'current'
                    && record.school_year !== activeYear
                    && isSchoolYearClosed(record.school_year)
                ) {
                    staleRecords.push(record);
                }
            });
        });

        if (!staleRecords.length) return false;

        const client = await getClient();
        const entriesByYear = await fetchGradeEntriesForYearRecords(staleRecords.map((record) => record.id));
        let modified = false;

        for (const record of staleRecords) {
            const entries = entriesByYear[record.id] || [];
            if (yearRecordHasProgress(record, entries)) continue;

            await client.from('grade_entries').delete().eq('school_year_record_id', record.id);
            const { error } = await client.from('student_school_years').delete().eq('id', record.id);
            if (error) {
                console.warn('[Academic Records] Could not remove stale school year:', error.message);
                continue;
            }
            modified = true;
        }

        return modified;
    }

    async function ensureCurrentSchoolYearRecord(studentId, gradeLevel, options = {}) {
        const client = await getClient();
        const year = currentSchoolYear();
        const { years, skipReconcile = false } = options;

        if (!skipReconcile) {
            await reconcileStaleCurrentYearRecords(studentId, year, years);
        }

        const cached = years?.find((record) => (
            record.school_year === year && record.entry_type === 'current'
        ));
        if (cached) return cached;

        const { data: existing, error: fetchError } = await client
            .from('student_school_years')
            .select('*')
            .eq('student_id', studentId)
            .eq('school_year', year)
            .eq('entry_type', 'current')
            .maybeSingle();
        if (fetchError) throw fetchError;
        if (existing) return existing;

        const { data, error } = await client
            .from('student_school_years')
            .insert({
                student_id: studentId,
                school_year: year,
                grade_level: gradeLevel,
                entry_type: 'current',
            })
            .select('*')
            .single();
        if (error) throw error;
        await seedCoreCourses(data.id, gradeLevel);
        return data;
    }

    async function seedCoreCourses(schoolYearRecordId, gradeLevel) {
        const client = await getClient();
        const types = isHighSchoolGrade(gradeLevel) ? HS_SEED_TYPES : LOWER_GRADE_SEED_TYPES;
        const rows = types.map((courseType, index) => ({
            school_year_record_id: schoolYearRecordId,
            course_name: '',
            course_type: courseType,
            is_core: true,
            sort_order: index,
        }));
        const { error } = await client.from('grade_entries').insert(rows);
        if (error) throw error;
    }

    async function ensureProgressReportTask(student, schoolYear = currentSchoolYear()) {
        const client = await getClient();
        const user = await getCurrentUser();
        if (!client || !user || !student?.id) return;

        const title = `${PROGRESS_TASK_PREFIX} ${studentDisplayName(student)}`;
        const url = `${PROGRESS_TASK_URL_PREFIX}${student.id}`;
        const dues = defaultProgressDueDates(schoolYear, student.current_grade_level);

        const { data: existing } = await client
            .from('family_documents')
            .select('id')
            .eq('user_id', user.id)
            .eq('url', url)
            .ilike('category', '%task%')
            .maybeSingle();

        if (existing?.id) {
            const { data: existingTask } = await client
                .from('family_documents')
                .select('due_date_2, visible_from_1, visible_from_2')
                .eq('id', existing.id)
                .maybeSingle();
            const patch = {};
            if (!existingTask?.due_date_2) patch.due_date_2 = dues.due_date_2;
            if (!existingTask?.visible_from_1) patch.visible_from_1 = dues.visible_from_1;
            if (!existingTask?.visible_from_2) patch.visible_from_2 = dues.visible_from_2;
            if (Object.keys(patch).length) {
                await client.from('family_documents').update(patch).eq('id', existing.id);
            }
            return;
        }

        const { error } = await client.from('family_documents').insert({
            user_id: user.id,
            title,
            description: `Enter ${schoolYear} semester grades and attendance for ${studentDisplayName(student)}. Tasks appear Dec 1 and May 1. Semester 1 is due Dec 31; Semester 2 is due ${semester2DueDate(schoolYear, student.current_grade_level)}.`,
            url,
            category: PROGRESS_TASK_CATEGORY,
            school_year: schoolYear,
            due_date_1: dues.due_date_1,
            due_date_2: dues.due_date_2,
            visible_from_1: dues.visible_from_1,
            visible_from_2: dues.visible_from_2,
            due_date_1_cleared: false,
        });
        if (error) console.warn('[Academic Records] Could not create progress task:', error.message);
    }

    async function removeProgressReportTaskIfComplete(studentId, yearRecord) {
        if (!yearRecord?.semester_2_locked) return;
        const client = await getClient();
        const user = await getCurrentUser();
        if (!client || !user) return;
        const url = `${PROGRESS_TASK_URL_PREFIX}${studentId}`;
        await client
            .from('family_documents')
            .delete()
            .eq('user_id', user.id)
            .eq('url', url)
            .ilike('category', '%task%');
    }

    async function addStudent(formData) {
        const client = await getClient();
        const user = await getCurrentUser();
        if (!client || !user) throw new Error('You must be logged in.');

        const firstName = String(formData.first_name || '').trim();
        const lastName = String(formData.last_name || '').trim();
        const gradeLevel = String(formData.grade_level || '').trim();
        if (!firstName || !gradeLevel) throw new Error('First name and grade level are required.');

        const priorStatus = !isHighSchoolGrade(gradeLevel)
            ? 'not_applicable'
            : (gradeLevel === '9' ? 'not_applicable' : 'pending');

        const { data: student, error } = await client
            .from('students')
            .insert({
                family_user_id: user.id,
                first_name: firstName,
                last_name: lastName,
                current_grade_level: gradeLevel,
                prior_years_status: priorStatus,
            })
            .select('*')
            .single();
        if (error) throw error;

        await ensureCurrentSchoolYearRecord(student.id, gradeLevel);
        await ensureProgressReportTask(student);
        return student;
    }

    async function setPriorYearsStatus(studentId, status) {
        const client = await getClient();
        const { error } = await client
            .from('students')
            .update({ prior_years_status: status, updated_at: new Date().toISOString() })
            .eq('id', studentId);
        if (error) throw error;
    }

    async function validatePriorYearAddition(studentId, schoolYear, gradeLevel) {
        const years = recordsLoadContext?.yearsByStudent?.[studentId]
            || await fetchSchoolYearsForStudent(studentId);

        const duplicateSchoolYear = years.find((year) => year.school_year === schoolYear);
        if (duplicateSchoolYear) {
            throw new Error(
                `This student already has a record for school year ${schoolYear}. Each school year can only be added once.`
            );
        }

        const duplicateGrade = years.find((year) => year.grade_level === gradeLevel);
        if (duplicateGrade) {
            const gradeLabel = formatGradeLabel(gradeLevel);
            throw new Error(
                `This student already has a record for ${gradeLabel} (school year ${duplicateGrade.school_year}). Each grade can only be added once.`
            );
        }

        return years;
    }

    function formatBackfillDuplicateError(err, schoolYear) {
        const msg = err?.message || String(err);
        const code = err?.code || '';
        if (code === '23505' || /duplicate key|unique constraint/i.test(msg)) {
            return `This student already has a record for school year ${schoolYear}. Each school year can only be added once.`;
        }
        return msg;
    }

    async function addBackfillYear(studentId, schoolYear, gradeLevel) {
        const client = await getClient();
        const { data, error } = await client
            .from('student_school_years')
            .insert({
                student_id: studentId,
                school_year: schoolYear,
                grade_level: gradeLevel,
                entry_type: 'backfill',
            })
            .select('*')
            .single();
        if (error) throw error;
        await seedCoreCourses(data.id, gradeLevel);
        return data;
    }

    async function fetchSchoolYearsForStudent(studentId) {
        const client = await getClient();
        const { data, error } = await client
            .from('student_school_years')
            .select('*')
            .eq('student_id', studentId)
            .order('school_year', { ascending: false });
        if (error) throw error;
        return data || [];
    }

    async function fetchGradeEntries(schoolYearRecordId) {
        const client = await getClient();
        const { data, error } = await client
            .from('grade_entries')
            .select('*')
            .eq('school_year_record_id', schoolYearRecordId)
            .order('sort_order', { ascending: true });
        if (error) throw error;
        const entries = data || [];
        rememberYearEntries(schoolYearRecordId, entries);
        return entries;
    }

    async function fetchSchoolYearsForStudents(studentIds) {
        if (!studentIds.length) return {};
        const client = await getClient();
        const { data, error } = await client
            .from('student_school_years')
            .select('*')
            .in('student_id', studentIds)
            .order('school_year', { ascending: false });
        if (error) throw error;

        const byStudent = {};
        (data || []).forEach((record) => {
            if (!byStudent[record.student_id]) byStudent[record.student_id] = [];
            byStudent[record.student_id].push(record);
        });
        return byStudent;
    }

    async function fetchGradeEntriesForYearRecords(yearRecordIds) {
        const uniqueIds = [...new Set((yearRecordIds || []).filter(Boolean))];
        if (!uniqueIds.length) return {};

        const client = await getClient();
        const byYear = {};
        const chunkSize = 40;

        for (let index = 0; index < uniqueIds.length; index += chunkSize) {
            const chunk = uniqueIds.slice(index, index + chunkSize);
            const { data, error } = await client
                .from('grade_entries')
                .select('*')
                .in('school_year_record_id', chunk)
                .order('sort_order', { ascending: true });
            if (error) throw error;

            (data || []).forEach((entry) => {
                const yearId = entry.school_year_record_id;
                if (!byYear[yearId]) byYear[yearId] = [];
                byYear[yearId].push(entry);
            });
        }

        uniqueIds.forEach((yearId) => rememberYearEntries(yearId, byYear[yearId] || []));
        return byYear;
    }

    async function ensureGradeEntriesCached(yearRecordIds) {
        if (!recordsLoadContext) return;
        const missing = [...new Set((yearRecordIds || []).filter(Boolean))]
            .filter((yearId) => !recordsLoadContext.entriesByYearId[yearId]);
        if (!missing.length) return;

        const fetched = await fetchGradeEntriesForYearRecords(missing);
        Object.assign(recordsLoadContext.entriesByYearId, fetched);

        if (lastAcademicRecordsUserId && Object.keys(fetched).length) {
            const yearFingerprints = {};
            missing.forEach((yearId) => {
                const yearRecord = recordsLoadContext.yearRecordsById?.[yearId];
                if (yearRecord) {
                    yearFingerprints[yearId] = buildYearFingerprint(yearRecord);
                }
            });
            saveSessionArCache(lastAcademicRecordsUserId, {
                entriesByYearId: fetched,
                yearFingerprints,
            });
            savePersistentArCache(lastAcademicRecordsUserId, {
                entriesByYearId: fetched,
                yearFingerprints,
            });
        }
    }

    async function saveGradeEntries(entries, gradeLevel) {
        assertHighSchoolPercentGrades(entries, gradeLevel, 'entries');
        const client = await getClient();
        const requirePercent = isHighSchoolGrade(gradeLevel);
        for (const entry of entries) {
            const finalGrade = requirePercent
                ? computeFinalGrade(entry.semester_1_grade, entry.semester_2_grade, true)
                : (computeFinalGrade(entry.semester_1_grade, entry.semester_2_grade, false) || entry.final_grade || null);

            const { error } = await client
                .from('grade_entries')
                .update({
                    course_name: entry.course_name || '',
                    course_type: entry.course_type || 'other',
                    semester_1_grade: entry.semester_1_grade || null,
                    semester_2_grade: entry.semester_2_grade || null,
                    final_grade: finalGrade || null,
                })
                .eq('id', entry.id);
            if (error) throw error;
        }
    }

    async function addCourseRow(schoolYearRecordId, sortOrder, courseType = 'elective') {
        const client = await getClient();
        const { data, error } = await client
            .from('grade_entries')
            .insert({
                school_year_record_id: schoolYearRecordId,
                course_name: '',
                course_type: courseType,
                is_core: false,
                sort_order: sortOrder,
            })
            .select('*')
            .single();
        if (error) throw error;
        return data;
    }

    function isBlankEntry(entry, semesterKey, isBackfill) {
        const name = String(entry.course_name || '').trim();
        const s1 = String(entry.semester_1_grade || '').trim();
        const s2 = String(entry.semester_2_grade || '').trim();
        const final = String(entry.final_grade || '').trim();
        if (isBackfill) return !name && !s1 && !s2 && !final;
        if (semesterKey === '1') return !name && !s1;
        if (semesterKey === '2') return !name && !s1 && !s2;
        return !name && !s1 && !s2 && !final;
    }

    function validateEntriesForSubmit(entries, yearRecord, gradeLevel, semesterKey) {
        const requirePercent = isHighSchoolGrade(gradeLevel);
        const isBackfill = yearRecord.entry_type === 'backfill';

        for (const entry of entries) {
            if (isBlankEntry(entry, semesterKey, isBackfill)) continue;

            const name = String(entry.course_name || '').trim();
            const type = entry.course_type || 'other';

            if (!name) {
                throw new Error('Enter a specific course name for every row (e.g. Geometry, not just Math).');
            }

            if (isHighSchoolGrade(gradeLevel) && !TRANSCRIPT_COURSE_TYPES.includes(type)) {
                throw new Error(`High school courses must use English, Math, Science, History, or Elective tags. Check "${name}".`);
            }

            if (isBackfill) {
                const s1 = String(entry.semester_1_grade || '').trim();
                const s2 = String(entry.semester_2_grade || '').trim();
                if (!s1) {
                    throw new Error(`Enter Semester 1 grades for "${name}" before submitting.`);
                }
                if (!s2) {
                    throw new Error(`Enter Semester 2 grades for "${name}" before submitting.`);
                }
                if (requirePercent && looksLikeLetterGrade(s1)) {
                    throw new Error(`High school Semester 1 grades must be percentages for "${name}". Use the Letter-to-percentage chart at the top of the page.`);
                }
                if (requirePercent && looksLikeLetterGrade(s2)) {
                    throw new Error(`High school Semester 2 grades must be percentages for "${name}". Use the Letter-to-percentage chart at the top of the page.`);
                }
                if (requirePercent && parsePercent(s1) === null) {
                    throw new Error(`High school Semester 1 grades must be percentages for "${name}".`);
                }
                if (requirePercent && parsePercent(s2) === null) {
                    throw new Error(`High school Semester 2 grades must be percentages for "${name}".`);
                }
                if (!requirePercent && !parsePercent(s1) && !parseLetterGrade(s1)) {
                    throw new Error(`Enter a letter (A–F) or percentage for "${name}" Semester 1.`);
                }
                if (!requirePercent && !parsePercent(s2) && !parseLetterGrade(s2)) {
                    throw new Error(`Enter a letter (A–F) or percentage for "${name}" Semester 2.`);
                }
                const final = getEffectiveFinal(entry, gradeLevel);
                if (!final) {
                    throw new Error(`Enter grades for "${name}" before submitting.`);
                }
                if (requirePercent && parsePercent(final) === null) {
                    throw new Error(`High school grades must be percentages (0–100) for "${name}".`);
                }
                continue;
            }

            if (semesterKey === '2') {
                const s1 = String(entry.semester_1_grade || '').trim();
                const s2 = String(entry.semester_2_grade || '').trim();
                if (requirePercent && looksLikeLetterGrade(s1)) {
                    throw new Error(
                        `Semester 1 grade for "${name}" must be a percentage, not a letter. Use the Letter-to-percentage chart at the top of the page.${yearRecord.semester_1_locked ? ' Contact the school office if Semester 1 is already submitted.' : ''}`
                    );
                }
                if (requirePercent && s1 && parsePercent(s1) === null) {
                    throw new Error(`Semester 1 grade for "${name}" must be a percentage (0–100).`);
                }
                const final = getEffectiveFinal(entry, gradeLevel);
                if (!final) {
                    throw new Error(`Enter grades for "${name}" before submitting.`);
                }
                if (requirePercent && parsePercent(final) === null) {
                    throw new Error(`High school grades must be percentages (0–100) for "${name}".`);
                }
            }

            if (semesterKey === '1') {
                const s1 = String(entry.semester_1_grade || '').trim();
                if (!s1) {
                    throw new Error(`Enter Semester 1 grades for "${name}" before submitting.`);
                }
                if (requirePercent && looksLikeLetterGrade(s1)) {
                    throw new Error(`High school Semester 1 grades must be percentages for "${name}". Use the Letter-to-percentage chart at the top of the page.`);
                }
                if (requirePercent && parsePercent(s1) === null) {
                    throw new Error(`High school Semester 1 grades must be percentages for "${name}".`);
                }
                if (!requirePercent && !parsePercent(s1) && !parseLetterGrade(s1)) {
                    throw new Error(`Enter a letter (A–F) or percentage for "${name}" Semester 1.`);
                }
            }

            if (semesterKey === '2') {
                const s2 = String(entry.semester_2_grade || '').trim();
                const s1 = String(entry.semester_1_grade || '').trim();
                if (!s2 && !s1) {
                    throw new Error(`Enter Semester 2 grades for "${name}" before submitting.`);
                }
                if (s2 && requirePercent && looksLikeLetterGrade(s2)) {
                    throw new Error(`High school Semester 2 grades must be percentages for "${name}". Use the Letter-to-percentage chart at the top of the page.`);
                }
                if (s2 && requirePercent && parsePercent(s2) === null) {
                    throw new Error(`High school Semester 2 grades must be percentages for "${name}".`);
                }
            }
        }
    }

    // Course rows for a year record, remembered when entries are loaded so lock checks
    // can tell whether a submitted Semester 1 was actually filled out.
    const yearEntriesRegistry = new Map();

    function rememberYearEntries(yearRecordId, entries) {
        if (!yearRecordId || !Array.isArray(entries)) return;
        yearEntriesRegistry.set(yearRecordId, entries);
    }

    function rememberEntriesByYearId(entriesByYearId) {
        Object.entries(entriesByYearId || {}).forEach(([yearId, entries]) => rememberYearEntries(yearId, entries));
    }

    function knownYearEntries(yearRecord) {
        if (!yearRecord) return null;
        return yearEntriesRegistry.get(yearRecord.id) || null;
    }

    function trimmedField(value) {
        return String(value ?? '').trim();
    }

    function courseLabel(entry, index) {
        const name = trimmedField(entry?.course_name);
        if (name) return `"${name}"`;
        const type = entry?.course_type ? courseTypeMeta(entry.course_type).label : '';
        return type ? `the ${type} row` : `course row ${index + 1}`;
    }

    // Semester 1 is incomplete when no course has a name, or a course row that is in use
    // (named, or holding a grade) is missing its name or its Semester 1 grade.
    function semester1MissingItems(entries) {
        const rows = Array.isArray(entries) ? entries : [];
        const missing = [];
        const named = rows.filter((entry) => trimmedField(entry.course_name));
        if (!named.length) missing.push('Add at least one course with a course name.');
        rows.forEach((entry, index) => {
            const name = trimmedField(entry.course_name);
            const s1 = trimmedField(entry.semester_1_grade);
            const s2 = trimmedField(entry.semester_2_grade);
            if (!name && !s1 && !s2) return;
            if (!name) missing.push(`Enter a course name for ${courseLabel(entry, index)}.`);
            if (!s1) missing.push(`Enter the Semester 1 grade for ${courseLabel(entry, index)}.`);
        });
        return missing;
    }

    function isSemester1Incomplete(yearRecord) {
        if (!yearRecord || yearRecord.entry_type === 'backfill') return false;
        const entries = knownYearEntries(yearRecord);
        if (!entries) return false;
        return semester1MissingItems(entries).length > 0;
    }

    // A Semester 1 that was submitted blank or unfinished stays open for the family.
    function isSemester1LockedEffective(yearRecord) {
        return Boolean(yearRecord?.semester_1_locked) && !isSemester1Incomplete(yearRecord);
    }

    function isSemester2Submitted(yearRecord) {
        return Boolean(yearRecord?.semester_2_submitted_at || yearRecord?.semester_2_locked);
    }

    // The whole year is final only after the end-of-year confirmation, which sets
    // year_locked and semester_2_locked. Records finalized by the old flow (Semester 2
    // submit set semester_2_locked) stay final. Admin reopen clears all three locks.
    function isYearFinalized(yearRecord) {
        if (!yearRecord) return false;
        return Boolean(yearRecord.year_locked || yearRecord.semester_2_locked);
    }

    function canEditSemester(yearRecord, semesterKey) {
        if (!yearRecord) return false;
        if (yearRecord.entry_type === 'backfill') {
            return !yearRecord.year_locked;
        }
        if (isYearFinalized(yearRecord)) return false;
        if (isSchoolYearClosed(yearRecord.school_year)) {
            return Boolean(yearRecord.admin_reopened_at);
        }
        if (semesterKey === '1') return !isSemester1LockedEffective(yearRecord);
        if (semesterKey === '2') return true;
        return false;
    }

    // Lets My Tasks load course rows so an unfinished but submitted Semester 1 is treated as open.
    async function primeYearEntries(yearRecords) {
        const ids = (yearRecords || [])
            .filter((year) => year && year.entry_type === 'current' && year.semester_1_locked && !knownYearEntries(year))
            .map((year) => year.id);
        if (!ids.length) return;
        try {
            await fetchGradeEntriesForYearRecords(ids);
        } catch (err) {
            console.warn('[Academic Records] Could not load courses for task status:', err?.message || err);
        }
    }

    async function ensureYearEntriesKnown(yearRecord) {
        if (!yearRecord || knownYearEntries(yearRecord)) return;
        try {
            await fetchGradeEntries(yearRecord.id);
        } catch (err) {
            console.warn('[Academic Records] Could not load courses for lock check:', err?.message || err);
        }
    }

    // Whole-year completeness: courses, Semester 1 and Semester 2 grades, finals, and attendance.
    function yearCompletionMissingItems(entries, attendance, gradeLevel) {
        const rows = Array.isArray(entries) ? entries : [];
        const missing = semester1MissingItems(rows);
        const requirePercent = isHighSchoolGrade(gradeLevel);
        rows.forEach((entry, index) => {
            const name = trimmedField(entry.course_name);
            const s1 = trimmedField(entry.semester_1_grade);
            const s2 = trimmedField(entry.semester_2_grade);
            if (!name && !s1 && !s2) return;
            if (!s2) missing.push(`Enter the Semester 2 grade for ${courseLabel(entry, index)}.`);
            if (name && (s1 || s2) && !trimmedField(getEffectiveFinal(entry, gradeLevel))) {
                missing.push(`Enter the final grade for ${courseLabel(entry, index)}.`);
            }
            if (requirePercent && s2 && parsePercent(s2) === null) {
                missing.push(`Use a percentage for the Semester 2 grade for ${courseLabel(entry, index)}.`);
            }
        });
        const a1 = attendance?.semester_1_attendance_days;
        const a2 = attendance?.semester_2_attendance_days;
        if (a1 === null || a1 === undefined || a1 === '') missing.push('Enter Semester 1 attendance (school days attended).');
        if (a2 === null || a2 === undefined || a2 === '') missing.push('Enter Semester 2 attendance (school days attended).');
        return [...new Set(missing)];
    }

    function missingItemsMessage(intro, missing) {
        return `${intro}\n\n${missing.map((item) => `• ${item}`).join('\n')}`;
    }

    async function submitSemester(yearRecord, semesterKey, ackName, entries, attendance = {}) {
        const client = await getClient();
        await ensureYearEntriesKnown(yearRecord);
        if (!canEditSemester(yearRecord, semesterKey)) {
            throw new Error('This semester is locked. Contact the school office to request changes.');
        }
        if (semesterKey === '2' && yearRecord.entry_type === 'current' && !isSemester2Open(yearRecord)) {
            throw new Error(`Semester 2 opens after the Semester 1 deadline (${semester1DeadlineLabel(yearRecord.school_year)}).`);
        }

        const gradeLevel = yearRecord.grade_level;
        validateEntriesForSubmit(entries, yearRecord, gradeLevel, semesterKey);
        validateAttendanceForSubmit(yearRecord, semesterKey, attendance);
        if (yearRecord.entry_type === 'current' && semesterKey === '1') {
            const missing = semester1MissingItems(entries);
            if (attendance.semester_1_attendance_days === null || attendance.semester_1_attendance_days === undefined) {
                missing.push('Enter Semester 1 attendance (school days attended).');
            }
            if (missing.length) {
                throw new Error(missingItemsMessage('Semester 1 is not complete yet, so it was not submitted. Please finish the following:', missing));
            }
        }
        if (yearRecord.entry_type === 'current' && semesterKey === '2') {
            const missing = yearCompletionMissingItems(entries, attendance, gradeLevel);
            if (missing.length) {
                throw new Error(missingItemsMessage('Semester 2 is not complete yet, so it was not submitted. Please finish the following:', missing));
            }
        }
        await saveGradeEntries(entries, gradeLevel);
        rememberYearEntries(yearRecord.id, entries.map((entry) => ({ ...(entry || {}) })));

        const now = new Date().toISOString();
        const patch = { updated_at: now, admin_reopened_at: null, admin_reopened_note: null };

        if (attendance.semester_1_attendance_days !== null && attendance.semester_1_attendance_days !== undefined) {
            patch.semester_1_attendance_days = attendance.semester_1_attendance_days;
        }
        if (attendance.semester_2_attendance_days !== null && attendance.semester_2_attendance_days !== undefined) {
            patch.semester_2_attendance_days = attendance.semester_2_attendance_days;
        }

        if (yearRecord.entry_type === 'backfill') {
            Object.assign(patch, {
                year_locked: true,
                year_submitted_at: now,
                year_ack_name: ackName,
            });
        } else if (semesterKey === '1') {
            Object.assign(patch, {
                semester_1_locked: true,
                semester_1_submitted_at: now,
                semester_1_ack_name: ackName,
            });
        } else {
            // Semester 2 submit records the submission only. The year is locked later,
            // by the end-of-year confirmation.
            Object.assign(patch, {
                semester_2_submitted_at: now,
                semester_2_ack_name: ackName,
            });
        }

        const { data, error } = await client
            .from('student_school_years')
            .update(patch)
            .eq('id', yearRecord.id)
            .select('*')
            .single();
        if (error) throw error;

        if (data.entry_type === 'current' && semesterKey === '1') {
            const currentUser = await getCurrentUser();
            await client
                .from('family_documents')
                .update({ due_date_1_cleared: true })
                .eq('user_id', currentUser?.id)
                .eq('url', `${PROGRESS_TASK_URL_PREFIX}${yearRecord.student_id}`)
                .ilike('category', '%task%');

            const { data: gradStudent } = await client
                .from('students')
                .select('*')
                .eq('id', yearRecord.student_id)
                .maybeSingle();
            if (gradStudent?.current_grade_level === '12' && window.GraduationTasks?.ensureGraduationTask) {
                await window.GraduationTasks.ensureGraduationTask(gradStudent, data.school_year);
            }
            if (gradStudent?.current_grade_level === 'K' && window.KindergartenGraduationTasks?.ensureKindergartenGraduationTask) {
                await window.KindergartenGraduationTasks.ensureKindergartenGraduationTask(gradStudent, data.school_year);
            }
        }



        if (data.entry_type === 'backfill') {
            await maybeMarkPriorYearsComplete(yearRecord.student_id);
        }

        return data;
    }

    async function maybeMarkPriorYearsComplete(studentId) {
        const client = await getClient();
        const { data: student } = await client.from('students').select('*').eq('id', studentId).maybeSingle();
        if (!student || !isHighSchoolGrade(student.current_grade_level)) return;

        const years = await fetchSchoolYearsForStudent(studentId);
        const backfills = years.filter((y) => y.entry_type === 'backfill');
        const allLocked = backfills.length > 0 && backfills.every((y) => y.year_locked);
        if (allLocked && student.prior_years_status === 'pending') {
            await setPriorYearsStatus(studentId, 'complete');
        }
    }

    async function adminReopenSchoolYear(yearRecordId, note) {
        const client = await getClient();
        const { data, error } = await client
            .from('student_school_years')
            .update({
                semester_1_locked: false,
                semester_2_locked: false,
                year_locked: false,
                admin_reopened_at: new Date().toISOString(),
                admin_reopened_note: note || null,
                updated_at: new Date().toISOString(),
            })
            .eq('id', yearRecordId)
            .select('*')
            .single();
        if (error) throw error;

        if (data.entry_type === 'current') {
            const { data: student } = await client.from('students').select('*').eq('id', data.student_id).maybeSingle();
            if (student) await ensureProgressReportTask(student, data.school_year);
        }

        return data;
    }

    function buildCourseTypeOptions(selectedType, gradeLevel) {
        const isHs = isHighSchoolGrade(gradeLevel);
        const allowed = isHs
            ? COURSE_TYPES.filter((item) => TRANSCRIPT_COURSE_TYPES.includes(item.id))
            : COURSE_TYPES;
        return allowed.map((item) => `
            <option value="${item.id}" ${item.id === selectedType ? 'selected' : ''}>${escapeHtml(item.label)}</option>
        `).join('');
    }

    function computeEntryCredits(entry, gradeLevel, yearComplete) {
        if (!isHighSchoolGrade(gradeLevel)) return 0;
        if (!TRANSCRIPT_COURSE_TYPES.includes(entry.course_type)) return 0;
        if (!yearComplete) return 0;

        const final = getEffectiveFinal(entry, gradeLevel);
        if (!isPassingGrade(final, true)) return 0;
        return 1;
    }

    function summarizeCredits(entries, gradeLevel, yearComplete) {
        const totals = { english: 0, math: 0, science: 0, history: 0, elective: 0 };
        for (const entry of entries) {
            const credits = computeEntryCredits(entry, gradeLevel, yearComplete);
            if (credits && totals[entry.course_type] !== undefined) {
                totals[entry.course_type] += credits;
            }
        }
        return totals;
    }

    function getCompletedHighSchoolYears(years) {
        return (years || []).filter((year) => {
            if (!isHighSchoolGrade(year.grade_level)) return false;
            return year.entry_type === 'backfill'
                ? year.year_locked
                : year.semester_2_locked;
        });
    }

    function canRenderHeaderCreditsFromCache(years, entriesByYear) {
        const completedYears = getCompletedHighSchoolYears(years);
        if (!completedYears.length) return false;
        return completedYears.every((year) => Array.isArray(entriesByYear?.[year.id]));
    }

    function summarizeCumulativeCreditsFromData(years, entriesByYear) {
        const totals = { english: 0, math: 0, science: 0, history: 0, elective: 0 };

        for (const year of getCompletedHighSchoolYears(years)) {
            const entries = entriesByYear?.[year.id] || [];
            const yearTotals = summarizeCredits(entries, year.grade_level, true);
            TRANSCRIPT_COURSE_TYPES.forEach((type) => {
                totals[type] += yearTotals[type] || 0;
            });
        }

        return totals;
    }

    function buildHeaderCreditsHtml(student, years, entriesByYearId) {
        if (!isHighSchoolGrade(student.current_grade_level)) return '';

        const canRender = canRenderHeaderCreditsFromCache(years, entriesByYearId);
        const creditLine = canRender
            ? formatCumulativeCreditsLine(summarizeCumulativeCreditsFromData(years, entriesByYearId))
            : '';
        const hydratedAttr = canRender ? ' data-ar-header-credits-hydrated="1"' : '';

        if (creditLine) {
            return `<span class="ar-student-panel-credits" data-ar-header-credits="${student.id}" data-grade-level="${escapeHtml(student.current_grade_level)}"${hydratedAttr}>Credits: ${escapeHtml(creditLine)}</span>`;
        }

        return `<span class="ar-student-panel-credits" data-ar-header-credits="${student.id}" data-grade-level="${escapeHtml(student.current_grade_level)}"></span>`;
    }

    function applyHeaderCreditsForStudent(studentId) {
        const el = document.querySelector(`[data-ar-header-credits="${studentId}"]`);
        if (!el || el.dataset.arHeaderCreditsHydrated === '1') return true;

        const years = recordsLoadContext?.yearsByStudent?.[studentId];
        const entriesByYearId = recordsLoadContext?.entriesByYearId;
        if (!years || !entriesByYearId || !canRenderHeaderCreditsFromCache(years, entriesByYearId)) {
            return false;
        }

        const creditLine = formatCumulativeCreditsLine(
            summarizeCumulativeCreditsFromData(years, entriesByYearId)
        );
        if (creditLine) {
            el.textContent = `Credits: ${creditLine}`;
        }
        el.dataset.arHeaderCreditsHydrated = '1';
        return true;
    }

    async function hydrateAllHeaderCredits(students) {
        const hsStudents = (students || []).filter((student) => isHighSchoolGrade(student.current_grade_level));
        if (!hsStudents.length) return;

        hsStudents.forEach((student) => {
            applyHeaderCreditsForStudent(student.id);
        });

        await Promise.all(hsStudents.map(async (student) => {
            const el = document.querySelector(`[data-ar-header-credits="${student.id}"]`);
            if (el?.dataset.arHeaderCreditsHydrated === '1') return;
            await hydrateHeaderCreditsForStudent(student.id);
        }));
    }

    async function summarizeCumulativeCredits(studentId, gradeLevel, options = {}) {
        if (!isHighSchoolGrade(gradeLevel)) return null;

        const years = options.years || await fetchSchoolYearsForStudent(studentId);
        const entriesByYear = options.entriesByYear || null;
        const totals = { english: 0, math: 0, science: 0, history: 0, elective: 0 };

        for (const year of years) {
            if (!isHighSchoolGrade(year.grade_level)) continue;
            const complete = year.entry_type === 'backfill'
                ? year.year_locked
                : year.semester_2_locked;
            if (!complete) continue;

            const entries = entriesByYear
                ? (entriesByYear[year.id] || [])
                : await fetchGradeEntries(year.id);
            const yearTotals = summarizeCredits(entries, year.grade_level, true);
            TRANSCRIPT_COURSE_TYPES.forEach((type) => {
                totals[type] += yearTotals[type] || 0;
            });
        }

        return totals;
    }

    function formatCumulativeCreditsLine(totals) {
        if (!totals) return '';
        return TRANSCRIPT_COURSE_TYPES.map((type) => {
            const earned = totals[type] || 0;
            const required = AL_GRAD_CREDIT_REQUIREMENTS[type];
            return `${courseTypeMeta(type).label} ${earned}/${required}`;
        }).join(', ');
    }

    function captureExpandState(root) {
        if (!root) return null;

        const unique = (items) => [...new Set(items.filter(Boolean))];

        const studentYearTabs = {};
        root.querySelectorAll('[data-ar-student-tabs]').forEach((el) => {
            const studentId = el.dataset.arStudentTabs;
            if (!studentId) return;
            const yearId = el.dataset.arActiveYear;
            if (yearId) studentYearTabs[studentId] = yearId;
        });

        const addPanel = root.querySelector('#ar-add-panel');

        return {
            studentIds: unique(Array.from(root.querySelectorAll('.student-record-panel[open]')).map((el) => el.dataset.studentId)),
            studentYearTabs,
            addStudentOpen: isAddPanelOpen(addPanel),
            addPanelMode: addPanel?.dataset.arAddMode || ADD_MODE_STUDENT,
        };
    }

    function normalizeExpandState(state) {
        if (!state) return null;
        return {
            studentIds: Array.isArray(state.studentIds) ? state.studentIds : [],
            studentYearTabs: state.studentYearTabs && typeof state.studentYearTabs === 'object'
                ? state.studentYearTabs
                : {},
            addStudentOpen: Boolean(state.addStudentOpen),
            addPanelMode: state.addPanelMode || ADD_MODE_STUDENT,
            scrollAnchor: state.scrollAnchor || null,
        };
    }

    function findScrollAnchorElement(anchorId) {
        if (!anchorId) return null;
        return document.querySelector(`[data-ar-scroll-anchor="${anchorId}"]`)
            || document.querySelector(`[data-ar-transcript="${anchorId}"]`)
            || document.querySelector(`[data-ar-year-panel="${anchorId}"]:not(.hidden)`);
    }

    function restoreScrollAnchor(anchorId) {
        if (!anchorId) return;
        const scrollToAnchor = () => {
            const el = findScrollAnchorElement(anchorId);
            if (el) scrollToElementWithOffset(el, { extra: 10, behavior: 'instant' });
        };
        requestAnimationFrame(() => {
            requestAnimationFrame(scrollToAnchor);
            setTimeout(scrollToAnchor, 120);
            setTimeout(scrollToAnchor, 350);
        });
    }

    function restoreExpandState(root, state) {
        const normalized = normalizeExpandState(state);
        if (!root || !normalized) return;

        const openStudentId = normalized.studentIds[normalized.studentIds.length - 1];
        if (openStudentId) {
            const panel = root.querySelector(`#student-panel-${openStudentId}`);
            if (panel) panel.setAttribute('open', '');
        }

        if (openStudentId && normalized.studentYearTabs[openStudentId]) {
            showStudentYearTab(openStudentId, normalized.studentYearTabs[openStudentId]);
        }

        if (normalized.addStudentOpen) {
            toggleAddPanel(true);
        } else {
            closeAddPanel();
        }

        if (normalized.addPanelMode) {
            setAddPanelMode(normalized.addPanelMode);
        }
    }

    function buildCreditChipsHtml(totals, options = {}) {
        const { showRequired = false, pending = false } = options;
        const chips = TRANSCRIPT_COURSE_TYPES.map((type) => {
            const meta = courseTypeMeta(type);
            const earned = totals[type] || 0;
            const required = AL_GRAD_CREDIT_REQUIREMENTS[type];
            let value;
            if (pending) {
                value = '—';
            } else if (showRequired) {
                value = `${earned}/${required}`;
            } else {
                value = String(earned);
            }
            const complete = showRequired && earned >= required;
            const chipClass = [
                'ar-credit-chip',
                complete ? 'is-complete' : '',
                pending ? 'is-pending' : '',
            ].filter(Boolean).join(' ');
            return `
                <div class="${chipClass}">
                    <span class="ar-credit-chip-label">${escapeHtml(meta.label)}</span>
                    <span class="ar-credit-chip-value">${escapeHtml(value)}</span>
                </div>
            `;
        }).join('');

        return `<div class="ar-credit-chips">${chips}</div>`;
    }

    function buildCreditsSummaryHtml(yearRecord, entries, gradeLevel, studentId) {
        if (!isHighSchoolGrade(gradeLevel)) return '';

        const yearComplete = yearRecord.entry_type === 'backfill'
            ? yearRecord.year_locked
            : yearRecord.semester_2_locked;
        const yearTotals = summarizeCredits(entries, gradeLevel, yearComplete);
        const yearTotal = TRANSCRIPT_COURSE_TYPES.reduce((sum, type) => sum + (yearTotals[type] || 0), 0);
        const badgeLabel = yearComplete
            ? (yearTotal ? `${yearTotal} credit${yearTotal === 1 ? '' : 's'} this year` : 'No credits yet')
            : 'Pending Semester 2';
        const yearNote = yearComplete
            ? (yearTotal
                ? `Passing courses in ${yearRecord.school_year} earn 1 credit each.`
                : 'Passing courses earn 1 credit each once grades are submitted.')
            : `Credits for ${yearRecord.school_year} are calculated after Semester 2 is submitted. Each passing course earns 1 credit.`;

        return `
            <div class="ar-supplemental-card ar-accent-credits ar-credits-summary"
                 data-credits-summary="${yearRecord.id}" data-student-id="${studentId}" data-grade-level="${escapeHtml(gradeLevel)}">
                ${buildSupplementalCardHeader(
                    'Graduation tracking',
                    'Credit summary',
                    `<span class="ar-credits-badge${yearComplete ? ' is-complete' : ''}">${escapeHtml(badgeLabel)}</span>`
                )}

                <div class="ar-credits-section">
                    <p class="ar-credits-section-label">This school year</p>
                    ${buildCreditChipsHtml(yearTotals, { pending: !yearComplete })}
                    <p class="ar-credits-section-note">${escapeHtml(yearNote)}</p>
                </div>

                <div class="ar-credits-section ar-credits-section--cumulative">
                    <p class="ar-credits-section-label">Toward graduation</p>
                    <div data-cumulative-credits="${studentId}">
                        <div class="ar-credits-loading">Loading cumulative totals...</div>
                    </div>
                </div>

                <p class="ar-credits-footnote">Alabama graduation requires 4 English, 4 Math, 4 Science, 4 History, and 8 Electives. Tag each course so credits count correctly.</p>
            </div>
        `;
    }

    function canAddCourse(yearRecord, readonly = false) {
        if (readonly) return false;
        return canEditSemester(yearRecord, '1') || canEditSemester(yearRecord, '2');
    }

    function canEditCourseName(yearRecord, readonly = false) {
        if (readonly) return false;
        if (yearRecord.entry_type === 'backfill') {
            return !yearRecord.year_locked;
        }
        return canEditSemester(yearRecord, '1') || canEditSemester(yearRecord, '2');
    }

    function canEditCourseType(yearRecord, entry, readonly = false) {
        if (readonly) return false;
        if (yearRecord.entry_type === 'backfill') {
            return !yearRecord.year_locked;
        }
        if (isSemester1LockedEffective(yearRecord) && String(entry.semester_1_grade || '').trim()) {
            return false;
        }
        return canEditSemester(yearRecord, '1') || canEditSemester(yearRecord, '2');
    }

    function canRemoveCourseEntry(yearRecord, entry, readonly = false) {
        if (readonly || entry.is_core) return false;
        if (yearRecord.entry_type === 'backfill') {
            return !yearRecord.year_locked;
        }
        if (isSemester1LockedEffective(yearRecord)) return false;
        return canEditSemester(yearRecord, '1') || canEditSemester(yearRecord, '2');
    }

    function buildGradeEntryRowHtml(entry, yearRecord, options = {}) {
        const gradeLevel = options.gradeLevel || resolveGradeLevel(yearRecord, options.student);
        const isHs = isHighSchoolGrade(gradeLevel);
        const readonly = options.readonly || false;
        const editCourseName = canEditCourseName(yearRecord, readonly);
        const editCourseType = canEditCourseType(yearRecord, entry, readonly);
        const type = entry.course_type || 'other';
        const meta = courseTypeMeta(type);
        const editS1 = canEditGradeField(yearRecord, 'semester_1_grade', gradeLevel) && !readonly;
        const editS2 = canEditGradeField(yearRecord, 'semester_2_grade', gradeLevel) && !readonly;
        const editFinal = canEditGradeField(yearRecord, 'final_grade', gradeLevel) && !readonly;
        const s2Pending = !readonly && yearRecord.entry_type === 'current'
            && canEditSemester(yearRecord, '2') && !isSemester2Open(yearRecord);
        const s2FieldClass = s2Pending ? ' ar-grade-field--pending' : '';
        const autoFinal = isHs;
        const displayFinal = autoFinal
            ? computeFinalGrade(entry.semester_1_grade, entry.semester_2_grade, true)
            : (computeFinalGrade(entry.semester_1_grade, entry.semester_2_grade, false) || entry.final_grade || '');

        const finalLabel = `Final${isHs ? ' %' : ''}`;
        const showRemove = canRemoveCourseEntry(yearRecord, entry, readonly);

        return `
            <tr class="border-b border-slate-100" data-entry-id="${entry.id}">
                <td class="py-2 pr-2 align-top" data-label="Course">
                    <div class="flex items-start gap-2">
                        <div class="flex-1 min-w-0">
                            <select class="form-input w-full px-2 py-2 text-xs border border-slate-300 rounded-xl mb-1"
                                    data-field="course_type"
                                    ${editCourseType ? '' : 'disabled'}>
                                ${buildCourseTypeOptions(type, gradeLevel)}
                            </select>
                            <input type="text" class="form-input w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                                   value="${escapeHtml(entry.course_name || '')}"
                                   data-field="course_name"
                                   placeholder="${escapeHtml(meta.placeholder)}"
                                   ${editCourseName ? '' : 'readonly'}>
                        </div>
                        ${showRemove ? `
                            <button type="button" class="ar-remove-course-btn shrink-0"
                                    title="Remove course"
                                    onclick="window.AcademicRecords.handleRemoveCourse('${entry.id}', '${yearRecord.id}')">Remove</button>
                        ` : ''}
                    </div>
                </td>
                <td class="py-2 px-2 align-top" data-label="Semester 1${isHs ? ' %' : ''}">
                    <input type="text" class="form-input w-full px-3 py-2 text-sm border border-slate-300 rounded-xl ar-grade-s1"
                           value="${escapeHtml(entry.semester_1_grade || '')}"
                           data-field="semester_1_grade"
                           placeholder="${escapeHtml(gradePlaceholder(gradeLevel, 's1'))}"
                           ${editS1 ? '' : 'readonly'}>
                </td>
                <td class="py-2 px-2 align-top${s2Pending ? ' ar-semester-field--pending' : ''}" data-label="Semester 2${isHs ? ' %' : ''}">
                    <input type="text" class="form-input w-full px-3 py-2 text-sm border border-slate-300 rounded-xl ar-grade-s2${s2FieldClass}"
                           value="${escapeHtml(entry.semester_2_grade || '')}"
                           data-field="semester_2_grade"
                           placeholder="${escapeHtml(gradePlaceholder(gradeLevel, 's2'))}"
                           ${editS2 ? '' : 'readonly'}
                           ${s2Pending ? 'disabled' : ''}>
                </td>
                <td class="py-2 pl-2 align-top${s2Pending ? ' ar-semester-field--pending' : ''}" data-label="${finalLabel || 'Final'}">
                    <input type="text" class="form-input w-full px-3 py-2 text-sm border border-slate-300 rounded-xl ar-grade-final ${autoFinal ? 'bg-slate-50' : ''}${s2Pending ? ' ar-grade-field--pending' : ''}"
                           value="${escapeHtml(displayFinal)}"
                           data-field="final_grade"
                           placeholder="${escapeHtml(gradePlaceholder(gradeLevel, 'final'))}"
                           ${editFinal ? '' : 'readonly'}
                           ${autoFinal ? 'readonly' : ''}>
                </td>
            </tr>
        `;
    }

    function buildGradeTableHtml(yearRecord, entries, options = {}) {
        const gradeLevel = resolveGradeLevel(yearRecord, options.student);
        const isBackfill = yearRecord.entry_type === 'backfill';
        const isHs = isHighSchoolGrade(gradeLevel);
        const readonly = options.readonly || false;
        const calSem = getCalendarSemester(yearRecord.school_year);
        const canAdd = canAddCourse(yearRecord, readonly);

        const rowOptions = { ...options, gradeLevel };
        let rows = '';
        for (const entry of entries) {
            rows += buildGradeEntryRowHtml(entry, yearRecord, rowOptions);
        }

        const gradeLabel = isHs ? '%' : '';
        const headers = `<th class="text-left text-xs font-semibold text-slate-600 pb-2">Course</th><th class="text-left text-xs font-semibold text-slate-600 pb-2">Sem 1 ${gradeLabel}</th><th class="text-left text-xs font-semibold text-slate-600 pb-2">Sem 2 ${gradeLabel}</th><th class="text-left text-xs font-semibold text-slate-600 pb-2">Final ${gradeLabel}</th>`;

        const addCourseBtn = canAdd ? `
            <button type="button" class="ar-supplemental-btn ar-supplemental-btn--secondary ar-add-course-btn"
                    onclick="window.AcademicRecords.handleAddCourse('${yearRecord.id}')">+ Add course</button>
        ` : '';

        const s2Due = semester2DueDate(yearRecord.school_year, gradeLevel);
        const semNote = isBackfill
            ? `Prior year: enter Semester 1 and Semester 2 grades, attendance, and finals. ${isHs ? 'Percentages only; finals auto-calculate.' : 'Letter or percentage.'}`
            : (calSem === '1'
                ? 'Semester 1 (Jul–Dec): enter Semester 1 grades and attendance. Due Dec 31.'
                : `Semester 2 (Jan–May): enter Semester 2 grades and attendance. Due ${s2Due}. Finals auto-calculate for high school.`);

        return `
            <div class="ar-supplemental-card ar-accent-courses ar-courses-panel">
                ${buildSupplementalCardHeader('Grades', 'Courses')}
                <p class="ar-supplemental-lead">${escapeHtml(semNote)}</p>
                <div class="overflow-x-auto ar-grade-scroll">
                    <table class="w-full min-w-[640px] text-sm ar-grade-table"
                           data-year-record-id="${yearRecord.id}"
                           data-grade-level="${escapeHtml(gradeLevel)}"
                           data-readonly="${readonly ? '1' : '0'}">
                        <thead><tr>${headers}</tr></thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
                ${addCourseBtn}
            </div>
        `;
    }

    function updateFinalForRow(row, gradeLevel) {
        if (!row) return;
        const s1 = row.querySelector('[data-field="semester_1_grade"]')?.value || '';
        const s2 = row.querySelector('[data-field="semester_2_grade"]')?.value || '';
        const finalInput = row.querySelector('[data-field="final_grade"]');
        if (!finalInput) return;

        const requirePercent = isHighSchoolGrade(gradeLevel);
        if (requirePercent) {
            finalInput.value = computeFinalGrade(s1, s2, true);
            return;
        }

        const computed = computeFinalGrade(s1, s2, false);
        if (computed) {
            finalInput.value = computed;
        }
    }

    function scrollToGradeConversionChart() {
        const helpBanner = document.querySelector('.ar-grade-help');
        if (helpBanner) {
            helpBanner.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
        }
        document.getElementById('academic-records-root')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function showHighSchoolPercentOnlyNotice(options = {}) {
        let modal = document.getElementById('ar-hs-percent-notice-modal');
        const bodyCopy = options.existingRecord
            ? 'This high school record still has letter grades where <strong>percentages (0–100)</strong> are required. Update each highlighted grade using the <strong>Letter-to-percentage chart</strong> at the top of this page.'
            : 'For grades 9–12, enter semester grades as <strong>percentages (0–100)</strong>, not letter grades. If you graded with letters, use the <strong>Letter-to-percentage chart</strong> at the top of this page to find the matching percentage.';

        if (!modal) {
            document.body.insertAdjacentHTML('beforeend', `
                <div id="ar-hs-percent-notice-modal" class="hidden" role="dialog" aria-modal="true" aria-labelledby="ar-hs-percent-notice-title">
                    <button type="button" class="ar-grade-chart-backdrop" aria-label="Close" data-ar-hs-percent-backdrop></button>
                    <div class="ar-grade-chart-panel">
                        <h3 id="ar-hs-percent-notice-title" class="heading-serif text-xl text-navy tracking-tight text-center">Percentages only for high school</h3>
                        <p id="ar-hs-percent-notice-body" class="text-sm text-slate-600 mt-3 text-center leading-relaxed"></p>
                        <div class="mt-6 flex flex-col gap-2">
                            <button type="button" id="ar-hs-percent-chart-btn"
                                    class="w-full min-h-[2.75rem] px-4 py-3 rounded-2xl text-sm font-semibold bg-navy hover:bg-[#0F3A5F] text-white border border-navy">
                                View conversion chart
                            </button>
                            <button type="button" id="ar-hs-percent-close"
                                    class="w-full min-h-[2.75rem] px-4 py-3 rounded-2xl text-sm font-semibold bg-white hover:bg-slate-50 text-navy border border-slate-200">
                                Got it
                            </button>
                        </div>
                    </div>
                </div>
            `);

            modal = document.getElementById('ar-hs-percent-notice-modal');
            const close = () => {
                modal?.classList.add('hidden');
                document.documentElement.classList.remove('app-dialog-open');
                document.body.classList.remove('app-dialog-open');
            };

            modal?.querySelector('[data-ar-hs-percent-backdrop]')?.addEventListener('click', close);
            document.getElementById('ar-hs-percent-close')?.addEventListener('click', close);
            document.getElementById('ar-hs-percent-chart-btn')?.addEventListener('click', () => {
                close();
                scrollToGradeConversionChart();
                showGradeEquivalencyChart();
            });
            modal?.addEventListener('keydown', (event) => {
                if (event.key === 'Escape' && modal && !modal.classList.contains('hidden')) close();
            });
        }

        if (modal.parentElement !== document.body) {
            document.body.appendChild(modal);
        }

        const bodyEl = document.getElementById('ar-hs-percent-notice-body');
        if (bodyEl) {
            bodyEl.innerHTML = bodyCopy;
        }

        document.documentElement.classList.add('app-dialog-open');
        document.body.classList.add('app-dialog-open');
        modal.classList.remove('hidden');
        document.getElementById('ar-hs-percent-close')?.focus({ preventScroll: true });
    }

    function handleHighSchoolGradeBlur(input, row, gradeLevel) {
        if (!input || !isHighSchoolGrade(gradeLevel)) return;

        const value = String(input.value || '').trim();
        if (!value) {
            input.dataset.lastValidGrade = '';
            updateFinalForRow(row, gradeLevel);
            return;
        }

        if (parsePercent(value) !== null) {
            input.dataset.lastValidGrade = value;
            updateFinalForRow(row, gradeLevel);
            return;
        }

        if (looksLikeLetterGrade(value)) {
            input.value = input.dataset.lastValidGrade || '';
            updateFinalForRow(row, gradeLevel);
            showHighSchoolPercentOnlyNotice();
        }
    }

    function flagHighSchoolLetterGradeInputs(table, gradeLevel) {
        if (!table || !isHighSchoolGrade(gradeLevel)) return false;

        let foundLetter = false;
        table.querySelectorAll('.ar-grade-s1, .ar-grade-s2').forEach((input) => {
            if (!looksLikeLetterGrade(input.value)) {
                input.classList.remove('ar-grade-letter-invalid');
                return;
            }

            foundLetter = true;
            input.classList.add('ar-grade-letter-invalid');
            if (!input.readOnly && !input.disabled) {
                input.dataset.lastValidGrade = '';
            }
        });
        return foundLetter;
    }

    function bindGradeRowEvents(row, gradeLevel) {
        if (!row || row.dataset.arGradeRowBound === '1') return;
        row.dataset.arGradeRowBound = '1';

        row.querySelectorAll('.ar-grade-s1, .ar-grade-s2').forEach((input) => {
            input.addEventListener('focus', () => {
                const current = String(input.value || '').trim();
                input.dataset.lastValidGrade = looksLikeLetterGrade(current) ? '' : current;
            });
            input.addEventListener('input', () => {
                updateFinalForRow(row, gradeLevel);
                if (isHighSchoolGrade(gradeLevel) && looksLikeLetterGrade(input.value)) {
                    handleHighSchoolGradeBlur(input, row, gradeLevel);
                }
            });
            input.addEventListener('blur', () => handleHighSchoolGradeBlur(input, row, gradeLevel));
        });
    }

    function bindGradeTableEvents(root = document) {
        const scope = root?.querySelectorAll ? root : document;
        scope.querySelectorAll('.ar-grade-table').forEach((table) => {
            if (table.dataset.arGradeBound === '1') return;
            table.dataset.arGradeBound = '1';

            const gradeLevel = table.dataset.gradeLevel || '';
            const readonly = table.dataset.readonly === '1';
            table.querySelectorAll('tr[data-entry-id]').forEach((row) => {
                bindGradeRowEvents(row, gradeLevel);
            });

            if (!readonly && flagHighSchoolLetterGradeInputs(table, gradeLevel)) {
                if (table.dataset.arLetterAuditNotified !== '1') {
                    table.dataset.arLetterAuditNotified = '1';
                    showHighSchoolPercentOnlyNotice({ existingRecord: true });
                }
            }
        });
    }

    async function fetchSchoolYearRecord(schoolYearRecordId) {
        const client = await getClient();
        const { data, error } = await client
            .from('student_school_years')
            .select('*')
            .eq('id', schoolYearRecordId)
            .single();
        if (error) throw error;
        return data;
    }

    async function hydrateCumulativeCredits(scope) {
        const root = scope && scope.querySelectorAll ? scope : document;
        const blocks = root.querySelectorAll
            ? root.querySelectorAll('[data-cumulative-credits]')
            : document.querySelectorAll('[data-cumulative-credits]');

        await Promise.all(Array.from(blocks).map(async (block) => {
            if (block.dataset.cumulativeCreditsHydrated === '1') return;

            const studentId = block.dataset.cumulativeCredits;
            const summary = block.closest('[data-credits-summary]');
            const level = summary?.dataset.gradeLevel || '9';

            try {
                const totals = await summarizeCumulativeCredits(studentId, level, {
                    years: recordsLoadContext?.yearsByStudent?.[studentId],
                    entriesByYear: recordsLoadContext?.entriesByYearId,
                });
                if (!totals) {
                    block.textContent = '';
                    return;
                }

                block.innerHTML = buildCreditChipsHtml(totals, { showRequired: true });
                block.dataset.cumulativeCreditsHydrated = '1';
            } catch (err) {
                block.textContent = '';
            }
        }));
    }

    async function hydrateHeaderCreditsForStudent(studentId) {
        const el = document.querySelector(`[data-ar-header-credits="${studentId}"]`);
        if (!el || el.dataset.arHeaderCreditsHydrated === '1') return;

        const level = el.dataset.gradeLevel || '';
        if (!isHighSchoolGrade(level)) return;

        try {
            const years = recordsLoadContext?.yearsByStudent?.[studentId]
                || await fetchSchoolYearsForStudent(studentId);
            const completedYearIds = years
                .filter((year) => {
                    if (!isHighSchoolGrade(year.grade_level)) return false;
                    return year.entry_type === 'backfill'
                        ? year.year_locked
                        : year.semester_2_locked;
                })
                .map((year) => year.id);

            await ensureGradeEntriesCached(completedYearIds);

            const totals = await summarizeCumulativeCredits(studentId, level, {
                years,
                entriesByYear: recordsLoadContext?.entriesByYearId,
            });
            const creditLine = formatCumulativeCreditsLine(totals);
            if (creditLine) {
                el.textContent = `Credits: ${creditLine}`;
            }
            el.dataset.arHeaderCreditsHydrated = '1';
        } catch (err) {
            el.textContent = '';
        }
    }

    async function preloadStudentYearPanels(targets) {
        await Promise.all((targets || []).map(async ({ studentId, yearId }) => {
            if (!studentId || !yearId) return;
            await ensureYearPanelLoaded(studentId, yearId);
            void hydrateHeaderCreditsForStudent(studentId);
        }));
    }

    function collectEntriesFromTable(container) {
        const rows = container.querySelectorAll('tr[data-entry-id]');
        return Array.from(rows).map((row) => {
            const entry = { id: row.dataset.entryId };
            row.querySelectorAll('[data-field]').forEach((input) => {
                entry[input.dataset.field] = input.value.trim();
            });
            return entry;
        });
    }

    function formatProgressDueDate(isoDate) {
        const raw = String(isoDate || '').split('T')[0];
        const parts = raw.split('-');
        if (parts.length === 3) return `${parts[1]}/${parts[2]}/${parts[0]}`;
        return raw;
    }

    function isProgressDueDatePast(isoDate) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const dueDay = new Date(`${String(isoDate).split('T')[0]}T00:00:00`);
        return dueDay < today;
    }

    function renderProgressReportDueDatesHtml(student, years, schoolYear = currentSchoolYear(), task = null) {
        const dues = defaultProgressDueDates(schoolYear, student?.current_grade_level);
        const current = (years || []).find((year) => (
            year.school_year === schoolYear && year.entry_type === 'current'
        ));
        const activePhase = task
            ? getProgressReportActivePhase(current, {
                visible_from_1: task.visible_from_1 || dues.visible_from_1,
                visible_from_2: task.visible_from_2 || dues.visible_from_2,
            })
            : (!isSemester1LockedEffective(current) ? '1' : (!isYearFinalized(current) ? '2' : null));

        const dueEntries = [
            {
                label: 'First Semester Due',
                date: task?.due_date_1 || dues.due_date_1,
                colorClass: 'text-sky-700',
                relevant: activePhase === '1',
            },
            {
                label: 'Second Semester Due',
                date: task?.due_date_2 || dues.due_date_2,
                colorClass: 'text-violet-700',
                relevant: activePhase === '2',
            },
        ];

        let overdue = false;
        const lines = dueEntries.map((entry) => {
            const entryOverdue = entry.relevant && isProgressDueDatePast(entry.date);
            if (entryOverdue) overdue = true;
            const overdueClass = entryOverdue ? 'text-red-600' : entry.colorClass;
            return `<div class="text-xs font-semibold ${overdueClass}">${escapeHtml(entry.label)} ${escapeHtml(formatProgressDueDate(entry.date))}</div>`;
        }).join('');

        return {
            html: `<div class="mt-2 space-y-0.5">${lines}</div>`,
            overdue,
        };
    }

    async function renderProgressReportTaskCard(task, studentId, options = {}) {
        const client = await getClient();
        let student = options.student;
        if (!student) {
            const { data } = await client.from('students').select('*').eq('id', studentId).maybeSingle();
            student = data;
        }
        if (!student) {
            return `<div class="hub-panel hub-panel-padded text-sm text-red-600">Student record not found for this task.</div>`;
        }

        const name = studentDisplayName(student);
        const years = options.years || await fetchSchoolYearsForStudent(studentId);
        const currentYear = currentSchoolYear();
        const current = years.find((y) => y.school_year === currentYear && y.entry_type === 'current');
        const statusLabel = getProgressStatusLabel(current, student?.current_grade_level);
        const closed = current && isSchoolYearClosed(current.school_year) && !current.admin_reopened_at;
        const dueDates = renderProgressReportDueDatesHtml(student, years, currentYear, task);
        const overdueIcon = dueDates.overdue
            ? '<span class="shrink-0 flex items-center justify-center w-7 h-7 rounded-full bg-red-100 text-red-600" title="Overdue"><i class="fas fa-exclamation text-sm"></i></span>'
            : (options.overdueIcon || '');

        let actionHint = `Enter ${name}'s grades in Academic Records.`;
        if (isYearFinalized(current)) {
            actionHint = `${currentYear} progress report is complete for ${name}.`;
        } else if (closed) {
            actionHint = `The ${currentYear} school year is closed. Contact the school office for changes.`;
        } else if (isSemester2Submitted(current)) {
            actionHint = `Semester 2 is submitted — review and confirm the whole ${currentYear} year for ${name} in Academic Records.`;
        } else if (isSemester1LockedEffective(current)) {
            actionHint = `Semester 1 is done — add Semester 2 grades, attendance, and finals for ${name} (due ${semester2DueDate(currentYear, student?.current_grade_level)}).`;
        } else {
            actionHint = `Add Semester 1 grades and attendance for ${name} (due Dec 31).`;
        }

        return `
            <div class="hub-surface-card relative" id="progress-task-${studentId}">
                <div class="flex items-start justify-between gap-3">
                    <div class="flex-1 min-w-0">
                        <h4 class="font-semibold text-lg text-navy">${escapeHtml(task.title)}</h4>
                        <p class="text-sm text-slate-600 mt-1">${escapeHtml(actionHint)}</p>
                        <p class="text-xs font-medium text-slate-500 mt-2">${escapeHtml(statusLabel)}</p>
                        ${dueDates.html}
                    </div>
                    ${overdueIcon}
                </div>
                <button type="button"
                        class="mt-4 w-full py-3 bg-navy hover:bg-[#0F3A5F] text-white font-semibold rounded-2xl text-sm transition-all active:scale-[0.985]"
                        onclick="window.AcademicRecords.openStudentRecord('${studentId}')">
                    Open ${escapeHtml(name)} in Academic Records
                </button>
            </div>
        `;
    }

    async function openStudentRecord(studentId) {
        if (!studentId) return;
        setFocusStudentId(studentId);
        if (typeof window.showDashboardTab === 'function') {
            window.showDashboardTab('academic-records');
        } else if (typeof window.loadAcademicRecords === 'function') {
            await window.loadAcademicRecords();
        }
    }

    function buildGradeHelpBanner() {
        const schoolYear = currentSchoolYear();
        return `
            <div class="ar-grade-help">
                <div class="ar-grade-help-header">
                    <span class="ar-grade-help-year">${escapeHtml(schoolYear)}</span>
                    <h3 class="ar-grade-help-title">Progress reports</h3>
                </div>
                <div class="ar-grade-help-grid">
                    <section class="ar-grade-help-block">
                        <h4 class="ar-grade-help-label">Entering grades</h4>
                        <ul class="ar-grade-help-list">
                            <li><strong>K–8</strong> Letter or percentage</li>
                            <li><strong>9–12</strong> Percentages only; finals auto-calculate</li>
                            <li>Name each course (e.g. Geometry) and tag the subject</li>
                            <li>Record attendance each semester before submitting</li>
                        </ul>
                    </section>
                    <section class="ar-grade-help-block ar-grade-help-dates">
                        <h4 class="ar-grade-help-label">Due dates</h4>
                        <dl class="ar-grade-help-dl">
                            <div><dt>Semester 1</dt><dd>Dec 31</dd></div>
                            <div><dt>Semester 2</dt><dd>May 31</dd></div>
                            <div><dt>Seniors</dt><dd>May 15</dd></div>
                        </dl>
                        <p class="ar-grade-help-note">School year ends May 31.</p>
                    </section>
                </div>
                <button type="button" class="ar-grade-chart-btn"
                        onclick="event.stopPropagation(); window.AcademicRecords.showGradeEquivalencyChart()">Letter-to-percentage chart</button>
            </div>
        `;
    }

    function buildAddModeSwitchHtml() {
        return `
            <div class="ar-add-mode-switch hub-tab-group" role="tablist" aria-label="Add type">
                <button type="button" class="hub-tab-btn is-active" data-ar-add-mode="${ADD_MODE_STUDENT}" aria-selected="true">Student</button>
                <button type="button" class="hub-tab-btn" data-ar-add-mode="${ADD_MODE_PRIOR}" aria-selected="false">Prior year</button>
            </div>
        `;
    }

    function buildAddStudentFormFields() {
        return `
            <form id="add-student-form" class="ar-add-form-grid">
                <div class="ar-add-field">
                    <label class="ar-add-label">First name</label>
                    <input name="first_name" required class="form-input w-full px-4 py-2.5 border border-slate-300 rounded-2xl text-sm">
                </div>
                <div class="ar-add-field">
                    <label class="ar-add-label">Last name</label>
                    <input name="last_name" class="form-input w-full px-4 py-2.5 border border-slate-300 rounded-2xl text-sm">
                </div>
                <div class="ar-add-field">
                    <label class="ar-add-label">Current grade</label>
                    <select name="grade_level" required class="form-input w-full px-4 py-2.5 border border-slate-300 rounded-2xl text-sm">
                        <option value="">Select grade</option>
                        ${GRADE_LEVELS.map((g) => `<option value="${g}">${escapeHtml(formatGradeLabel(g))}</option>`).join('')}
                    </select>
                </div>
                <div class="ar-add-actions">
                    <button type="button" id="add-student-submit-btn" class="ar-add-submit-btn">Add student</button>
                    <span id="add-student-status" class="text-sm text-slate-500 hidden"></span>
                </div>
            </form>
        `;
    }

    function buildAddPriorFormFields(students, backfillYears) {
        const studentOptions = students.map((student) => `
            <option value="${student.id}">${escapeHtml(studentDisplayName(student))}</option>
        `).join('');

        return `
            <form id="add-prior-form" class="ar-add-form-grid">
                <div class="ar-add-field">
                    <label class="ar-add-label">Student</label>
                    <select name="student_id" required class="form-input w-full px-4 py-2.5 border border-slate-300 rounded-2xl text-sm">
                        <option value="">Select student</option>
                        ${studentOptions}
                    </select>
                </div>
                <div class="ar-add-field">
                    <label class="ar-add-label">School year</label>
                    <select name="school_year" required class="form-input w-full px-4 py-2.5 border border-slate-300 rounded-2xl text-sm">
                        <option value="">Select year</option>
                        ${backfillYears.map((y) => `<option value="${y}">${y}</option>`).join('')}
                    </select>
                </div>
                <div class="ar-add-field">
                    <label class="ar-add-label">Grade that year</label>
                    <select name="grade_level" required class="form-input w-full px-4 py-2.5 border border-slate-300 rounded-2xl text-sm">
                        ${GRADE_LEVELS.map((g) => `<option value="${g}">${escapeHtml(formatGradeLabel(g))}</option>`).join('')}
                    </select>
                </div>
                <div class="ar-add-actions">
                    <button type="button" id="add-prior-submit-btn" class="ar-add-submit-btn ar-add-submit-btn--prior">Add prior year</button>
                    <span id="add-prior-status" class="text-sm text-slate-500 hidden"></span>
                </div>
            </form>
        `;
    }

    function buildAddPanelHeaderHtml() {
        return `
            <div class="ar-add-panel-header">
                <div class="ar-add-panel-header-text">
                    <h3 class="ar-add-panel-title">Add student or prior year</h3>
                </div>
                <button type="button" class="ar-add-close-btn" data-ar-add-close aria-label="Close add form">
                    <span class="ar-add-close-icon" aria-hidden="true">×</span>
                    <span>Close</span>
                </button>
            </div>
        `;
    }

    function buildAddPanelHtml(students, backfillYears, options = {}) {
        const { expanded = false, showModeSwitch = true, showClose = showModeSwitch } = options;
        const schoolYear = currentSchoolYear();

        return `
            <div id="ar-add-panel" class="ar-add-panel ${expanded ? '' : 'hidden'}" data-ar-add-mode="${ADD_MODE_STUDENT}" role="region" aria-label="Add student or prior year">
                <div class="ar-add-panel-body">
                    ${showClose ? buildAddPanelHeaderHtml() : ''}
                    ${showModeSwitch ? buildAddModeSwitchHtml() : ''}
                    <div id="ar-add-student-form-wrap" class="ar-add-form-wrap mt-4">
                        <p class="ar-add-help">Add each enrolled child. A ${escapeHtml(schoolYear)} progress report is created automatically.</p>
                        ${buildAddStudentFormFields()}
                    </div>
                    ${showModeSwitch ? `
                        <div id="ar-add-prior-form-wrap" class="ar-add-form-wrap mt-4 hidden">
                            <p class="ar-add-help">Add a school year before Summit. Enter both semesters, attendance, and finals.</p>
                            ${buildAddPriorFormFields(students, backfillYears)}
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }

    function buildAddToolbarHtml(students, backfillYears) {
        if (!students.length) {
            return `
                <div class="ar-add-toolbar ar-add-toolbar--empty mb-6">
                    <h3 class="text-sm font-semibold text-navy mb-3">Get started</h3>
                    ${buildAddPanelHtml(students, backfillYears, { expanded: true, showModeSwitch: false })}
                </div>
            `;
        }

        return `
            <div class="ar-add-zone">
                <div class="ar-add-toolbar">
                    <button type="button"
                            class="ar-add-trigger"
                            aria-expanded="false"
                            aria-controls="ar-add-panel">
                        <span class="ar-add-trigger-icon" aria-hidden="true">+</span>
                        <span>Add</span>
                    </button>
                </div>
                ${buildAddPanelHtml(students, backfillYears, { expanded: false, showModeSwitch: true })}
            </div>
        `;
    }

    function showGradeEquivalencyChart() {
        let modal = document.getElementById('ar-grade-chart-modal');
        if (!modal) {
            const rows = LETTER_GRADE_SCALE.map((row) => `
                <tr class="border-b border-slate-100">
                    <td class="py-2.5 font-semibold text-navy">${escapeHtml(row.letter)}</td>
                    <td class="py-2.5 text-slate-700">${escapeHtml(row.range)}</td>
                </tr>
            `).join('');

            document.body.insertAdjacentHTML('beforeend', `
                <div id="ar-grade-chart-modal" class="hidden" role="dialog" aria-modal="true" aria-labelledby="ar-grade-chart-title">
                    <button type="button" class="ar-grade-chart-backdrop" aria-label="Close" data-ar-grade-chart-backdrop></button>
                    <div class="ar-grade-chart-panel">
                        <h3 id="ar-grade-chart-title" class="heading-serif text-xl text-navy tracking-tight text-center">Letter to Percentage</h3>
                        <p class="text-sm text-slate-600 mt-2 text-center leading-relaxed">If you graded with letters, enter the matching percentage from this chart.</p>
                        <table class="ar-grade-chart-table text-sm mt-4">
                            <thead>
                                <tr class="border-b border-slate-200 text-xs font-semibold text-slate-500">
                                    <th class="pb-2">Letter</th>
                                    <th class="pb-2">Percentage range</th>
                                </tr>
                            </thead>
                            <tbody>${rows}</tbody>
                        </table>
                        <button type="button" id="ar-grade-chart-close" class="mt-6 w-full min-h-[2.75rem] px-4 py-3 rounded-2xl text-sm font-semibold bg-navy hover:bg-[#0F3A5F] text-white border border-navy">Got it</button>
                    </div>
                </div>
            `);

            modal = document.getElementById('ar-grade-chart-modal');
            const close = () => {
                modal?.classList.add('hidden');
                document.documentElement.classList.remove('app-dialog-open');
                document.body.classList.remove('app-dialog-open');
            };
            modal?.querySelector('[data-ar-grade-chart-backdrop]')?.addEventListener('click', close);
            document.getElementById('ar-grade-chart-close')?.addEventListener('click', close);
            modal?.addEventListener('keydown', (event) => {
                if (event.key === 'Escape' && modal && !modal.classList.contains('hidden')) close();
            });
        }

        if (modal.parentElement !== document.body) {
            document.body.appendChild(modal);
        }

        const chartTable = modal.querySelector('.ar-grade-chart-table') || modal.querySelector('table');
        if (chartTable && !chartTable.classList.contains('ar-grade-chart-table')) {
            chartTable.classList.add('ar-grade-chart-table');
        }

        document.documentElement.classList.add('app-dialog-open');
        document.body.classList.add('app-dialog-open');
        modal.classList.remove('hidden');
        document.getElementById('ar-grade-chart-close')?.focus({ preventScroll: true });
    }

    function shouldSkipAcademicRecordsReload(userId, options = {}) {
        if (options.force || options.expandState || options.scrollAnchor || getFocusStudentId()) return false;
        const root = document.getElementById('academic-records-root');
        if (!root?.querySelector('.student-record-panel')) return false;
        return Boolean(userId && userId === lastAcademicRecordsUserId);
    }

    async function loadAcademicRecords(options = {}) {
        const root = document.getElementById('academic-records-root');
        if (!root) return;

        const user = await getCurrentUser();
        if (!user) {
            root.innerHTML = '<div class="hub-empty-state">Please log in to manage academic records.</div>';
            return;
        }

        if (options.force) {
            clearAcademicRecordsCache(user.id, { persistent: true });
        }

        if (shouldSkipAcademicRecordsReload(user.id, options)) {
            const pendingFocusId = getFocusStudentId();
            if (pendingFocusId) {
                await focusStudentPanel(pendingFocusId);
                setFocusStudentId(null);
            }
            return;
        }

        const expandState = options.expandState
            || (root.querySelector('.student-record-panel') ? captureExpandState(root) : null);

        const persistentCache = options.force ? null : loadPersistentArCache(user.id);
        const canPaintFromCache = Boolean(
            !options.expandState
            && !options.force
            && persistentCache?.userId === user.id
            && persistentCache?.students?.length
            && persistentCache?.yearsByStudent
        );

        let paintedFromCache = false;
        if (canPaintFromCache) {
            paintedFromCache = paintAcademicRecordsFromCache(root, user, persistentCache, expandState);
        }

        if (!paintedFromCache) {
            root.innerHTML = '<div class="hub-empty-state">Loading academic records...</div>';
            recordsLoadContext = null;
        }

        try {
            const students = await fetchStudents(user.id);
            const backfillYears = priorSchoolYears(5);

            if (!students.length) {
                let html = buildGradeHelpBanner();
                html += buildAddToolbarHtml(students, backfillYears);
                html += '<div class="hub-empty-state">No students yet. Add each enrolled child above to begin tracking grades.</div>';
                root.innerHTML = html;
                bindAcademicRecordsDelegation();
                bindAddFormHandlers(root);
                bindStudentPanelBehavior(root);
                bindAddPanelControls(root);
                clearAcademicRecordsCache(user.id, { persistent: true });
                return;
            }

            const currentYear = currentSchoolYear();
            const studentIds = students.map((student) => student.id);
            let yearsByStudent = await fetchSchoolYearsForStudents(studentIds);
            const focusId = getFocusStudentId();
            const openStudentIds = new Set();
            if (focusId) openStudentIds.add(focusId);
            (expandState?.studentIds || []).forEach((studentId) => openStudentIds.add(studentId));

            const reconcileModified = await reconcileStaleCurrentYearRecordsBatch(
                students.filter((student) => student.current_grade_level),
                currentYear,
                yearsByStudent
            );

            let ensuredAny = false;
            await Promise.all(students
                .filter((student) => student.current_grade_level)
                .map(async (student) => {
                    const years = yearsByStudent[student.id] || [];
                    const hasCurrent = years.some((record) => (
                        record.school_year === currentYear && record.entry_type === 'current'
                    ));
                    if (hasCurrent) return;

                    await ensureCurrentSchoolYearRecord(student.id, student.current_grade_level, {
                        years,
                        skipReconcile: true,
                    });
                    ensuredAny = true;
                }));

            if (reconcileModified || ensuredAny) {
                yearsByStudent = await fetchSchoolYearsForStudents(studentIds);
            }

            const yearRecordsById = {};
            Object.values(yearsByStudent).forEach((years) => {
                years.forEach((record) => {
                    yearRecordsById[record.id] = record;
                });
            });

            const {
                mergedEntries,
                yearIdsNeedingFetch,
            } = resolveCachedEntriesForYears(yearRecordsById, user.id, options);

            const freshEntries = yearIdsNeedingFetch.length
                ? await fetchGradeEntriesForYearRecords(yearIdsNeedingFetch)
                : {};
            const entriesByYearId = { ...mergedEntries, ...freshEntries };

            persistAcademicRecordsCache(user.id, students, yearsByStudent, yearRecordsById, entriesByYearId);
            rememberEntriesByYearId(entriesByYearId);

            const catalogUnchanged = paintedFromCache
                && persistentCache
                && catalogFingerprintsMatch(persistentCache.catalogFingerprint, students, yearsByStudent);

            if (catalogUnchanged && yearIdsNeedingFetch.length === 0) {
                recordsLoadContext = {
                    studentsById: Object.fromEntries(students.map((student) => [student.id, student])),
                    yearsByStudent,
                    yearRecordsById,
                    entriesByYearId,
                };
                lastAcademicRecordsUserId = user.id;
                void hydrateAllHeaderCredits(students);
                const pendingFocusId = getFocusStudentId();
                if (pendingFocusId) {
                    await focusStudentPanel(pendingFocusId);
                    setFocusStudentId(null);
                }
                return;
            }

            const mountResult = mountAcademicRecordsDom(root, {
                user,
                students,
                yearsByStudent,
                entriesByYearId,
                expandState,
                focusId,
                openStudentIds,
            });

            await finishAcademicRecordsMount(root, {
                focusId,
                expandState,
                focusYearByStudent: mountResult.focusYearByStudent,
                preloadTargets: mountResult.preloadTargets,
            });
        } catch (err) {
            root.innerHTML = `<div class="text-red-600 text-sm p-4">Error loading academic records: ${escapeHtml(err.message || err)}</div>`;
        }
    }

    function renderSemesterActions(yearRecord, entries = null, student = null) {
        if (entries) rememberYearEntries(yearRecord.id, entries);
        const rows = entries || knownYearEntries(yearRecord) || [];
        const parts = [];
        const finalized = isYearFinalized(yearRecord);
        const s2Submitted = isSemester2Submitted(yearRecord);
        const gradeLevel = resolveGradeLevel(yearRecord, student);

        if (finalized) {
            const when = yearRecord.year_submitted_at || yearRecord.semester_2_submitted_at;
            parts.push(buildSupplementalStatusCard(
                `${yearRecord.school_year} confirmed complete${when ? ` ${new Date(when).toLocaleDateString()}` : ''}${yearRecord.year_ack_name ? ` by ${yearRecord.year_ack_name}` : ''}`,
                { title: 'Year confirmed' }
            ));
            return parts.join('');
        }

        if (canEditSemester(yearRecord, '1')) {
            const unfinished = yearRecord.semester_1_locked && isSemester1Incomplete(yearRecord);
            const note = unfinished
                ? 'Semester 1 was submitted before it was filled out, so it is still open. Add each course and its Semester 1 grade, then submit Semester 1 again.'
                : 'Type your full name to confirm grades and attendance are complete. Every course needs a name and a Semester 1 grade.';
            parts.push(`
                <div class="ar-supplemental-card ar-accent-submit ar-submit-panel">
                    ${buildSupplementalCardHeader('Signature', 'Submit Semester 1')}
                    <p class="ar-supplemental-muted ar-submit-note">${escapeHtml(note)}</p>
                    <input type="text" id="ack-s1-${yearRecord.id}" class="ar-supplemental-input" placeholder="Parent full name">
                    <button type="button" class="ar-supplemental-btn ar-supplemental-btn--primary"
                            onclick="window.AcademicRecords.submitFromSection('${yearRecord.id}', '1', this)">Submit Semester 1</button>
                </div>
            `);
        } else if (isSemester1LockedEffective(yearRecord)) {
            parts.push(buildSupplementalStatusCard(
                `Semester 1 submitted ${yearRecord.semester_1_submitted_at ? new Date(yearRecord.semester_1_submitted_at).toLocaleDateString() : ''}`,
                { title: 'Semester 1' }
            ));
        }

        if (s2Submitted && canEditSemester(yearRecord, '2')) {
            parts.push(buildYearConfirmationHtml(yearRecord, rows, gradeLevel));
            return parts.join('');
        }

        if (canEditSemester(yearRecord, '2')) {
            const sem2Open = isSemester2Open(yearRecord);
            const sem2PendingClass = sem2Open ? '' : ' ar-submit-panel--pending';
            const sem2Note = sem2Open
                ? 'Type your full name to submit Semester 2 grades and attendance. You will then review and confirm the whole year.'
                : `Semester 2 opens after the Semester 1 deadline (${semester1DeadlineLabel(yearRecord.school_year)}).`;
            parts.push(`
                <div class="ar-supplemental-card ar-accent-submit ar-submit-panel${sem2PendingClass}">
                    ${buildSupplementalCardHeader('Signature', 'Submit Semester 2')}
                    <p class="ar-supplemental-muted ar-submit-note">${escapeHtml(sem2Note)}</p>
                    <input type="text" id="ack-s2-${yearRecord.id}" class="ar-supplemental-input${sem2Open ? '' : ' ar-supplemental-input--pending'}" placeholder="Parent full name" ${sem2Open ? '' : 'disabled'}>
                    <button type="button" class="ar-supplemental-btn ar-supplemental-btn--primary"
                            onclick="window.AcademicRecords.submitFromSection('${yearRecord.id}', '2', this)" ${sem2Open ? '' : 'disabled'}>Submit Semester 2</button>
                </div>
            `);
        }

        return parts.join('');
    }

    function buildYearConfirmationHtml(yearRecord, entries, gradeLevel) {
        const rows = (entries || []).filter((entry) => (
            trimmedField(entry.course_name) || trimmedField(entry.semester_1_grade) || trimmedField(entry.semester_2_grade)
        ));
        const isHs = isHighSchoolGrade(gradeLevel);
        const attendance = {
            semester_1_attendance_days: yearRecord.semester_1_attendance_days,
            semester_2_attendance_days: yearRecord.semester_2_attendance_days,
        };
        const missing = yearCompletionMissingItems(entries || [], attendance, gradeLevel);
        const dash = (value) => escapeHtml(trimmedField(value) || '—');
        const reviewRows = rows.map((entry) => `
            <tr class="border-b border-slate-100">
                <td class="py-1.5 pr-2">${dash(entry.course_name)}</td>
                <td class="py-1.5 px-2">${dash(entry.semester_1_grade)}</td>
                <td class="py-1.5 px-2">${dash(entry.semester_2_grade)}</td>
                <td class="py-1.5 pl-2">${dash(getEffectiveFinal(entry, gradeLevel))}</td>
            </tr>
        `).join('');
        const a1 = yearRecord.semester_1_attendance_days;
        const a2 = yearRecord.semester_2_attendance_days;
        const total = (a1 ?? 0) + (a2 ?? 0);
        const submitted = yearRecord.semester_2_submitted_at
            ? ` ${new Date(yearRecord.semester_2_submitted_at).toLocaleDateString()}`
            : '';
        const missingHtml = missing.length
            ? `<div class="ar-supplemental-muted" style="color:#b91c1c">
                    <p class="font-semibold">Some items look missing. Fill them in above, or confirm below if everything your student needs is entered:</p>
                    <ul style="list-style:disc;padding-left:1.25rem">${missing.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
               </div>`
            : '';
        const confirmHtml = `<input type="text" id="ack-confirm-${yearRecord.id}" class="ar-supplemental-input" placeholder="Parent full name">
               <button type="button" class="ar-supplemental-btn ar-supplemental-btn--primary"
                       onclick="window.AcademicRecords.confirmYearFromSection('${yearRecord.id}', this)">Confirm the whole year is correct</button>`;
        return `
            <div class="ar-supplemental-card ar-accent-submit ar-submit-panel ar-year-confirm-panel">
                ${buildSupplementalCardHeader('Final step', 'Review and confirm the whole year')}
                <p class="ar-supplemental-muted ar-submit-note">Semester 2 was submitted${submitted}. Review both semesters, courses, final grades, and attendance. You can still change anything above until you confirm. After you confirm, the ${escapeHtml(yearRecord.school_year)} record is locked.</p>
                <div class="overflow-x-auto">
                    <table class="w-full text-sm">
                        <thead><tr>
                            <th class="text-left text-xs font-semibold text-slate-600 pb-1">Course</th>
                            <th class="text-left text-xs font-semibold text-slate-600 pb-1">Sem 1${isHs ? ' %' : ''}</th>
                            <th class="text-left text-xs font-semibold text-slate-600 pb-1">Sem 2${isHs ? ' %' : ''}</th>
                            <th class="text-left text-xs font-semibold text-slate-600 pb-1">Final${isHs ? ' %' : ''}</th>
                        </tr></thead>
                        <tbody>${reviewRows || '<tr><td colspan="4" class="py-1.5">No courses entered.</td></tr>'}</tbody>
                    </table>
                </div>
                <p class="ar-supplemental-muted">Attendance: Semester 1 ${a1 ?? '—'} days · Semester 2 ${a2 ?? '—'} days · Total ${a1 == null && a2 == null ? '—' : total} days</p>
                ${missingHtml}
                ${confirmHtml ? `<p class="ar-supplemental-muted ar-submit-note">Type your full name to confirm everything for the whole year is correct.</p>${confirmHtml}` : ''}
            </div>
        `;
    }

    function renderBackfillActions(yearRecord) {
        if (!canEditSemester(yearRecord, '1')) {
            return buildSupplementalStatusCard(
                `Prior year locked ${yearRecord.year_submitted_at ? new Date(yearRecord.year_submitted_at).toLocaleDateString() : ''}`,
                { title: 'Prior year' }
            );
        }
        return `
            <div class="ar-supplemental-card ar-accent-submit ar-submit-panel">
                ${buildSupplementalCardHeader('Signature', 'Submit prior year')}
                <p class="ar-supplemental-muted ar-submit-note">Type your full name to confirm this prior year record is complete.</p>
                <input type="text" id="ack-year-${yearRecord.id}" class="ar-supplemental-input" placeholder="Parent full name">
                <button type="button" class="ar-supplemental-btn ar-supplemental-btn--primary"
                        onclick="window.AcademicRecords.submitFromSection('${yearRecord.id}', '1', this)">Submit Semester 1 &amp; 2 &amp; Final</button>
            </div>
        `;
    }

    function getAckInputForYearRecord(yearRecordId, semesterKey) {
        const activePanel = document.querySelector(`[data-ar-year-panel="${yearRecordId}"]:not(.hidden)`);
        const candidateIds = semesterKey === '2'
            ? [`ack-s2-${yearRecordId}`]
            : [`ack-year-${yearRecordId}`, `ack-s1-${yearRecordId}`];

        for (const id of candidateIds) {
            const scoped = activePanel?.querySelector(`#${id}`);
            if (scoped) return scoped;
            const global = document.getElementById(id);
            if (global) return global;
        }
        return null;
    }

    function getAckInputFromSubmitTrigger(triggerEl, yearRecordId, semesterKey) {
        const panelInput = triggerEl?.closest('.ar-submit-panel')?.querySelector('input[id^="ack-"]');
        if (panelInput) return panelInput;
        return getAckInputForYearRecord(yearRecordId, semesterKey);
    }

    async function submitFromSection(yearRecordId, semesterKey, triggerEl) {
        const panel = document.querySelector(`[data-year-record-id="${yearRecordId}"]`)?.closest('.p-4, .hub-panel, details');
        const table = document.querySelector(`table[data-year-record-id="${yearRecordId}"]`);
        const ack = getAckInputFromSubmitTrigger(triggerEl, yearRecordId, semesterKey);
        const ackName = (ack?.value || '').trim();
        if (!ackName) {
            await window.showAppAlert?.('Please type your full name to confirm.');
            return;
        }
        try {
            const client = await getClient();
            const { data: yearRecord } = await client.from('student_school_years').select('*').eq('id', yearRecordId).single();
            const entries = collectEntriesFromTable(table);
            const attendance = collectAttendanceFromPanel(yearRecordId);
            const root = document.getElementById('academic-records-root');
            const expandState = root ? captureExpandState(root) : null;
            if (expandState) {
                expandState.scrollAnchor = yearRecordId;
            }
            await submitSemester(yearRecord, semesterKey, ackName, entries, attendance);
            await loadAcademicRecords({ expandState });
            if (typeof window.loadMyTasks === 'function') await window.loadMyTasks({ force: true });
        } catch (err) {
            await window.showAppAlert?.(err.message || String(err));
        }
    }

    async function askConfirmDespiteMissing(missing) {
        const message = [
            'Some subjects or grades look missing:',
            '',
            ...missing.map((item) => `• ${item}`),
            '',
            'If your student does not take one of these, or everything they need is entered, click the button below to confirm the whole year. Otherwise, go back and finish entering them.',
        ].join('\n');
        const resetMessageStyle = () => {
            const messageEl = document.getElementById('app-dialog-message');
            if (messageEl) {
                messageEl.style.whiteSpace = '';
                messageEl.style.textAlign = '';
            }
        };
        if (typeof window.showAppConfirm !== 'function') {
            return window.confirm(message);
        }
        try {
            // showAppConfirm creates the dialog synchronously, so style it right after opening.
            const pending = window.showAppConfirm({
                title: 'Some subjects or grades look missing',
                message,
                confirmLabel: 'I confirm all the subjects and grades I need are entered',
                cancelLabel: 'Go back and edit',
                tone: 'primary',
            });
            const openedMessageEl = document.getElementById('app-dialog-message');
            if (openedMessageEl) {
                openedMessageEl.style.whiteSpace = 'pre-line';
                openedMessageEl.style.textAlign = 'left';
            }
            const ok = await pending;
            return Boolean(ok);
        } finally {
            resetMessageStyle();
        }
    }

    async function confirmYearFromSection(yearRecordId, triggerEl) {
        const table = document.querySelector(`table[data-year-record-id="${yearRecordId}"]`);
        const ack = triggerEl?.closest('.ar-submit-panel')?.querySelector('input[id^="ack-confirm-"]')
            || document.getElementById(`ack-confirm-${yearRecordId}`);
        const ackName = (ack?.value || '').trim();
        if (!ackName) {
            await window.showAppAlert?.('Please type your full name to confirm.');
            return;
        }
        try {
            const client = await getClient();
            const { data: yearRecord, error: yearError } = await client
                .from('student_school_years')
                .select('*')
                .eq('id', yearRecordId)
                .single();
            if (yearError) throw yearError;
            if (yearRecord.entry_type !== 'current') {
                throw new Error('Only current school year records use the end-of-year confirmation.');
            }
            if (isYearFinalized(yearRecord)) {
                throw new Error('This school year is already confirmed.');
            }
            if (!isSemester2Submitted(yearRecord)) {
                throw new Error('Submit Semester 2 before confirming the whole year.');
            }
            await ensureYearEntriesKnown(yearRecord);
            if (!canEditSemester(yearRecord, '2')) {
                throw new Error('This school year is locked. Contact the school office to request changes.');
            }

            const entries = collectEntriesFromTable(table);
            const attendance = collectAttendanceFromPanel(yearRecordId);
            const gradeLevel = yearRecord.grade_level;
            // Soft block: missing courses or grades are listed in a popup. The year is locked
            // only if the family clicks the extra confirmation button there.
            const missing = yearCompletionMissingItems(entries, attendance, gradeLevel);
            if (missing.length) {
                const proceed = await askConfirmDespiteMissing(missing);
                if (!proceed) return;
            } else {
                validateEntriesForSubmit(entries, yearRecord, gradeLevel, '2');
            }

            await saveGradeEntries(entries, gradeLevel);
            rememberYearEntries(yearRecord.id, entries.map((entry) => ({ ...(entry || {}) })));

            const now = new Date().toISOString();
            const patch = {
                updated_at: now,
                year_locked: true,
                year_submitted_at: now,
                year_ack_name: ackName,
                semester_1_locked: true,
                semester_2_locked: true,
                admin_reopened_at: null,
                admin_reopened_note: null,
            };
            if (attendance.semester_1_attendance_days !== null && attendance.semester_1_attendance_days !== undefined) {
                patch.semester_1_attendance_days = attendance.semester_1_attendance_days;
            }
            if (attendance.semester_2_attendance_days !== null && attendance.semester_2_attendance_days !== undefined) {
                patch.semester_2_attendance_days = attendance.semester_2_attendance_days;
            }
            const { data, error } = await client
                .from('student_school_years')
                .update(patch)
                .eq('id', yearRecord.id)
                .select('*')
                .single();
            if (error) throw error;

            await removeProgressReportTaskIfComplete(yearRecord.student_id, data);

            const root = document.getElementById('academic-records-root');
            const expandState = root ? captureExpandState(root) : null;
            if (expandState) expandState.scrollAnchor = yearRecordId;
            await loadAcademicRecords({ expandState });
            if (typeof window.loadMyTasks === 'function') await window.loadMyTasks({ force: true });
        } catch (err) {
            await window.showAppAlert?.(err.message || String(err));
        }
    }

    async function handleAddStudent(event) {
        event.preventDefault();
        if (isAddingStudent) return;

        const form = event.target instanceof HTMLFormElement
            ? event.target
            : event.target.closest('form');
        if (!form) return;
        const submitBtn = document.getElementById('add-student-submit-btn');
        const statusEl = document.getElementById('add-student-status');
        const formData = Object.fromEntries(new FormData(form).entries());
        const firstName = String(formData.first_name || '').trim();
        const lastName = String(formData.last_name || '').trim();
        const displayName = [firstName, lastName].filter(Boolean).join(' ');

        try {
            const user = await getCurrentUser();
            if (!user) throw new Error('You must be logged in.');

            const duplicate = await findDuplicateStudent(user.id, firstName, lastName);
            if (duplicate) {
                const proceed = await window.showAppConfirm?.({
                    title: 'Student already exists',
                    message: `"${displayName}" is already in your academic records. Add another student with the same name anyway?`,
                    confirmLabel: 'Add anyway',
                    tone: 'primary',
                });
                if (!proceed) return;
            }

            isAddingStudent = true;
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = 'Adding student...';
            }
            if (statusEl) {
                statusEl.textContent = 'Creating student record...';
                statusEl.classList.remove('hidden');
            }

            const student = await addStudent(formData);
            form.reset();
            closeAddPanel();
            setFocusStudentId(student.id);
            await loadAcademicRecords({
                expandState: {
                    studentIds: [student.id],
                    studentYearTabs: {},
                    addStudentOpen: false,
                },
            });
            if (typeof window.OnboardingChecklist?.refresh === 'function') {
                await window.OnboardingChecklist.refresh();
            }
        } catch (err) {
            await window.showAppAlert?.(err.message || String(err));
        } finally {
            isAddingStudent = false;
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Add student';
            }
            if (statusEl) {
                statusEl.classList.add('hidden');
                statusEl.textContent = '';
            }
        }
    }

    async function adminDeleteStudent(studentId, familyUserId) {
        const client = await getClient();
        if (!client || !studentId) throw new Error('Missing student.');

        const { data: student } = await client
            .from('students')
            .select('id, first_name, last_name')
            .eq('id', studentId)
            .maybeSingle();
        if (!student) throw new Error('Student not found.');

        const name = studentDisplayName(student);
        const taskUrl = `${PROGRESS_TASK_URL_PREFIX}${studentId}`;

        if (familyUserId) {
            await client
                .from('family_documents')
                .delete()
                .eq('user_id', familyUserId)
                .eq('url', taskUrl)
                .ilike('category', '%task%');
        }

        const { error } = await client
            .from('students')
            .delete()
            .eq('id', studentId);
        if (error) throw error;

        return { name };
    }

    async function handleAddBackfill(event) {
        event.preventDefault();
        const form = event.target instanceof HTMLFormElement
            ? event.target
            : event.target.closest('form');
        if (!form) return;

        const formData = Object.fromEntries(new FormData(form).entries());
        const studentId = String(formData.student_id || '').trim();
        const schoolYear = String(formData.school_year || '').trim();
        const gradeLevel = String(formData.grade_level || '').trim();
        const submitBtn = document.getElementById('add-prior-submit-btn');
        const statusEl = document.getElementById('add-prior-status');

        if (!studentId) {
            await window.showAppAlert?.('Please select a student.');
            return;
        }

        try {
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = 'Adding...';
            }
            if (statusEl) {
                statusEl.textContent = 'Creating prior year record...';
                statusEl.classList.remove('hidden');
            }

            await validatePriorYearAddition(studentId, schoolYear, gradeLevel);
            const yearRecord = await addBackfillYear(studentId, schoolYear, gradeLevel);
            form.reset();
            closeAddPanel();
            setFocusStudentId(studentId);
            await loadAcademicRecords({
                expandState: buildExpandStateForStudent(studentId, yearRecord.id),
            });
            if (typeof window.OnboardingChecklist?.refresh === 'function') {
                await window.OnboardingChecklist.refresh();
            }
        } catch (err) {
            const message = /already has a record/i.test(err?.message || '')
                ? err.message
                : formatBackfillDuplicateError(err, schoolYear);
            await window.showAppAlert?.(message);
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Add prior year';
            }
            if (statusEl) {
                statusEl.classList.add('hidden');
                statusEl.textContent = '';
            }
        }
    }

    async function handleAddCourse(yearRecordId) {
        const table = document.querySelector(`table[data-year-record-id="${yearRecordId}"]`);
        const tbody = table?.querySelector('tbody');
        if (!table || !tbody) {
            await window.showAppAlert?.('Could not find the grade table. Please refresh the page and try again.');
            return;
        }

        try {
            const yearRecord = await fetchSchoolYearRecord(yearRecordId);
            const entries = await fetchGradeEntries(yearRecordId);
            const nextOrder = entries.length
                ? Math.max(...entries.map((entry) => entry.sort_order || 0)) + 1
                : 0;
            const newEntry = await addCourseRow(yearRecordId, nextOrder, 'elective');

            const gradeLevel = resolveGradeLevel(yearRecord);
            tbody.insertAdjacentHTML('beforeend', buildGradeEntryRowHtml(newEntry, yearRecord, { gradeLevel }));

            const newRow = tbody.querySelector(`tr[data-entry-id="${newEntry.id}"]`);
            bindGradeRowEvents(newRow, gradeLevel);
            newRow?.querySelector('[data-field="course_name"]')?.focus({ preventScroll: true });
        } catch (err) {
            await window.showAppAlert?.(err.message || String(err));
        }
    }

    async function handleRemoveCourse(entryId, yearRecordId) {
        const proceed = await window.showAppConfirm?.({
            title: 'Remove course',
            message: 'Remove this course row? You can add it again before submitting.',
            confirmLabel: 'Remove',
            tone: 'danger',
        });
        if (!proceed) return;

        try {
            const yearRecord = await fetchSchoolYearRecord(yearRecordId);
            const client = await getClient();
            const { data: entry, error: fetchError } = await client
                .from('grade_entries')
                .select('*')
                .eq('id', entryId)
                .single();
            if (fetchError) throw fetchError;
            await ensureYearEntriesKnown(yearRecord);
            if (!canRemoveCourseEntry(yearRecord, entry)) {
                if (entry?.is_core) {
                    throw new Error('Core courses cannot be removed.');
                }
                if (yearRecord.entry_type === 'current' && isSemester1LockedEffective(yearRecord)) {
                    throw new Error('Added courses cannot be removed after Semester 1 is submitted. You can still add courses for Semester 2.');
                }
                throw new Error('This record is locked. Contact the school office to request changes.');
            }

            const { error } = await client.from('grade_entries').delete().eq('id', entryId);
            if (error) throw error;

            document.querySelector(`tr[data-entry-id="${entryId}"]`)?.remove();
        } catch (err) {
            await window.showAppAlert?.(err.message || String(err));
        }
    }

    const CHANGE_LOG_EVENT_LABELS = {
        record_created: 'Record created',
        record_deleted: 'Record deleted',
        semester_1_submitted: 'Semester 1 submitted',
        semester_2_submitted: 'Semester 2 submitted',
        year_confirmed: 'Whole year confirmed',
        year_confirmed_with_missing: 'Whole year confirmed with missing items',
        admin_reopened: 'Reopened by admin',
        course_added: 'Course row added',
        course_removed: 'Course row removed',
        course_edited: 'Course changed',
        grade_edited: 'Grade changed',
        attendance_edited: 'Attendance changed',
        lock_changed: 'Lock changed',
    };

    const CHANGE_LOG_FIELD_LABELS = {
        course_name: 'Course name',
        course_type: 'Course type',
        semester_1_grade: 'Semester 1 grade',
        semester_2_grade: 'Semester 2 grade',
        final_grade: 'Final grade',
        semester_1_attendance_days: 'Semester 1 attendance',
        semester_2_attendance_days: 'Semester 2 attendance',
        semester_1_submitted_at: 'Semester 1 submitted',
        semester_2_submitted_at: 'Semester 2 submitted',
        year_locked: 'Year lock',
        semester_1_locked: 'Semester 1 lock',
        locks: 'Locks',
    };

    function formatChangeLogTime(value) {
        if (!value) return '';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return String(value);
        return date.toLocaleString('en-US', {
            timeZone: 'America/Chicago',
            month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
        }) + ' CT';
    }

    function formatChangeLogValue(field, value) {
        if (value === null || value === undefined || String(value).trim() === '') return '—';
        if (field === 'semester_1_submitted_at' || field === 'semester_2_submitted_at') {
            return formatChangeLogTime(value) || String(value);
        }
        return String(value);
    }

    // Read-only history for one school year record, from academic_record_change_log.
    async function buildAdminChangeHistoryHtml(yearRecordId) {
        let rows = [];
        let loadError = '';
        try {
            const client = await getClient();
            const { data, error } = await client
                .from('academic_record_change_log')
                .select('*')
                .eq('school_year_record_id', yearRecordId)
                .order('changed_at', { ascending: false })
                .limit(300);
            if (error) throw error;
            rows = data || [];
        } catch (err) {
            loadError = err?.message || String(err);
        }

        let body;
        if (loadError) {
            body = `<p class="ar-supplemental-muted">Change history could not be loaded: ${escapeHtml(loadError)}</p>`;
        } else if (!rows.length) {
            body = '<p class="ar-supplemental-muted">No changes recorded yet. Logging started when the change log was added.</p>';
        } else {
            const items = rows.map((row) => {
                const eventLabel = CHANGE_LOG_EVENT_LABELS[row.event] || row.event;
                const who = row.actor_email || (row.actor_kind === 'system' ? 'System' : 'Unknown user');
                const kind = row.actor_kind === 'staff' ? 'staff' : (row.actor_kind === 'family' ? 'family' : (row.actor_kind || ''));
                const fieldLabel = row.field_name ? (CHANGE_LOG_FIELD_LABELS[row.field_name] || row.field_name) : '';
                const course = row.course_label ? ` · ${escapeHtml(row.course_label)}` : '';
                const hideValues = ['semester_1_submitted_at', 'semester_2_submitted_at'].includes(row.field_name);
                const values = row.field_name && !hideValues
                    ? `<div class="text-xs text-slate-600">${escapeHtml(fieldLabel)}: ${escapeHtml(formatChangeLogValue(row.field_name, row.old_value))} → ${escapeHtml(formatChangeLogValue(row.field_name, row.new_value))}</div>`
                    : '';
                const missing = Array.isArray(row.missing_items) && row.missing_items.length
                    ? `<ul class="text-xs" style="color:#b91c1c;list-style:disc;padding-left:1.25rem">${row.missing_items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
                    : '';
                const note = row.note ? `<div class="text-xs text-slate-500">${escapeHtml(row.note)}</div>` : '';
                const warn = row.event === 'year_confirmed_with_missing' ? ' style="color:#b91c1c"' : '';
                return `
                    <li class="py-1.5 border-b border-slate-100">
                        <div class="text-sm"><span class="font-semibold"${warn}>${escapeHtml(eventLabel)}</span>${course}</div>
                        ${values}
                        ${missing}
                        ${note}
                        <div class="text-xs text-slate-500">${escapeHtml(formatChangeLogTime(row.changed_at))} · ${escapeHtml(who)}${kind ? ` (${escapeHtml(kind)})` : ''}</div>
                    </li>`;
            }).join('');
            body = `<ul class="mt-1">${items}</ul>`;
        }

        return `
            <details class="ar-supplemental-card ar-change-history mt-3" data-ar-change-history="${escapeHtml(yearRecordId)}">
                <summary class="cursor-pointer text-sm font-semibold text-navy">Change history${rows.length ? ` (${rows.length})` : ''}</summary>
                ${body}
            </details>
        `;
    }

    async function renderAdminFamilyAcademicRecords(container, familyUserId) {
        if (!container) return;

        if (!familyUserId) {
            container.innerHTML = '<span class="text-slate-500">Select a family to view academic records.</span>';
            return;
        }

        container.innerHTML = '<div class="text-slate-500">Loading academic records...</div>';

        try {
            const students = await fetchStudentsForFamily(familyUserId);
            if (!students.length) {
                container.innerHTML = '<div class="text-slate-500 text-xs italic">No students on file for this family yet.</div>';
                return;
            }

            const currentYear = currentSchoolYear();
            let html = '<div class="ar-admin-records-root space-y-3">';

            for (let studentIndex = 0; studentIndex < students.length; studentIndex += 1) {
                const student = students[studentIndex];
                const studentAccent = getStudentAccentClass(studentIndex);
                const years = await fetchSchoolYearsForStudent(student.id);
                const currentRecord = years.find((y) => y.school_year === currentYear && y.entry_type === 'current');
                const statusLabel = getProgressStatusLabel(currentRecord, student.current_grade_level);
                const gradeLabel = formatGradeLabel(student.current_grade_level);
                const sortedYears = sortSchoolYearsForDisplay(years, currentYear);
                const defaultYearId = currentRecord?.id || sortedYears[0]?.id || null;
                const activeYearId = defaultYearId;

                let creditHeaderHtml = '';
                if (isHighSchoolGrade(student.current_grade_level)) {
                    const cumulative = await summarizeCumulativeCredits(student.id, student.current_grade_level);
                    const creditLine = formatCumulativeCreditsLine(cumulative);
                    if (creditLine) {
                        creditHeaderHtml = `<span class="ar-student-panel-credits">Credits: ${escapeHtml(creditLine)}</span>`;
                    }
                }

                const studentRightHtml = `
                    <span class="ar-admin-student-summary-right text-right">
                        <button type="button"
                                class="ar-admin-student-delete text-xs px-2 py-0.5 border border-red-200 text-red-600 rounded hover:bg-red-50 shrink-0"
                                data-student-id="${student.id}"
                                onclick="event.preventDefault(); event.stopPropagation(); adminDeleteStudent(this)">Delete student</button>
                        <div class="ar-admin-student-meta text-[10px] text-slate-500 mt-0.5">
                            <div>Prior years: ${escapeHtml(student.prior_years_status || 'pending')}</div>
                        </div>
                        ${creditHeaderHtml}
                    </span>
                `;

                let yearTabButtonsHtml = '';
                let yearTabPanelsHtml = '';
                if (!sortedYears.length) {
                    yearTabPanelsHtml = '<p class="text-sm text-slate-500 py-2">No school year records yet.</p>';
                } else {
                    for (const yearRecord of sortedYears) {
                        const isActiveYear = activeYearId === yearRecord.id;
                        yearTabButtonsHtml += buildYearTabButton(student.id, yearRecord, isActiveYear);
                        const entries = await fetchGradeEntries(yearRecord.id);
                        const historyHtml = await buildAdminChangeHistoryHtml(yearRecord.id);
                        yearTabPanelsHtml += buildYearTabPanel(
                            student.id,
                            yearRecord.id,
                            buildSchoolYearDetailHtml(yearRecord, entries, student, { readonly: true, admin: true }) + historyHtml,
                            isActiveYear
                        );
                    }
                }

                const studentYearsHtml = sortedYears.length
                    ? buildStudentYearTabsShell(student.id, yearTabButtonsHtml, yearTabPanelsHtml, activeYearId, defaultYearId)
                    : yearTabPanelsHtml;

                html += `
                    <details class="ar-accordion ar-student-panel ${studentAccent} student-record-panel" id="student-panel-${student.id}" data-student-id="${student.id}" data-admin-student="${student.id}">
                        ${buildStudentPanelSummary(student, {
                            gradeLabel,
                            statusLabel,
                            rightExtraHtml: studentRightHtml,
                            extraClass: 'ar-student-panel-trigger cursor-pointer',
                        })}
                        <div class="ar-accordion-body">
                            <div id="student-content-top-${student.id}" class="ar-student-content-top">
                                ${studentYearsHtml}
                            </div>
                        </div>
                    </details>
                `;
            }

            html += '</div>';
            container.innerHTML = html;
            bindStudentPanelBehavior(container);
            bindBackToStudentTop(container);
            bindTranscriptHandlers(container);
            bindAccordionControls(container);
            bindAttendanceEvents(container);
            hydrateCumulativeCredits();
        } catch (err) {
            container.innerHTML = `<div class="text-red-600 text-xs">${escapeHtml(err.message || String(err))}</div>`;
        }
    }

    async function markNoPriorYears(studentId) {
        try {
            await setPriorYearsStatus(studentId, 'not_applicable');
            await loadAcademicRecords({
                expandState: buildExpandStateForStudent(studentId),
            });
            if (typeof window.OnboardingChecklist?.refresh === 'function') {
                await window.OnboardingChecklist.refresh();
            }
        } catch (err) {
            await window.showAppAlert?.(err.message || String(err));
        }
    }

    window.AcademicRecords = {
        GRADE_LEVELS,
        COURSE_TYPES,
        AL_GRAD_CREDIT_REQUIREMENTS,
        LETTER_GRADE_SCALE,
        PROGRESS_TASK_PREFIX,
        PROGRESS_TASK_URL_PREFIX,
        currentSchoolYear,
        priorSchoolYears,
        formatGradeLabel,
        studentDisplayName,
        isHighSchoolGrade,
        parseProgressReportStudentId,
        percentToGpa,
        renderProgressReportTaskCard,
        openStudentRecord,
        showStudentYearTab,
        scrollToStudentTop,
        toggleAddPanel,
        dismissAddPanel,
        collapseStudentPanels,
        focusStudentPanel,
        setAddPanelMode,
        loadAcademicRecords,
        clearAcademicRecordsCache,
        showGradeEquivalencyChart,
        handleAddStudent,
        handleAddCourse,
        handleRemoveCourse,
        handleAddBackfill,
        markNoPriorYears,
        submitFromSection,
        primeYearEntries,
        confirmYearFromSection,
        fetchStudents,
        ensureProgressReportTask,
        adminReopenSchoolYear,
        adminDeleteStudent,
        renderAdminFamilyAcademicRecords,
        defaultProgressDueDates,
        todayIsoDate,
        getProgressReportActivePhase,
        isProgressReportTaskVisible,
        studentDisplayName,
        exportProgressReportPdf,
        isProgressReportExportable,
    };

    window.loadAcademicRecords = loadAcademicRecords;
})();