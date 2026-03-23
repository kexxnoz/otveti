function normalizeBasePath(path) {
  return path.endsWith('/') ? path : `${path}/`;
}

const dataBaseMeta = document.querySelector('meta[name="pdd-data-base"]');
const DATA_BASE_URL = normalizeBasePath(dataBaseMeta?.content || '../extracted_data/chunks/');
const INDEX_URL = `${DATA_BASE_URL}index.json`;
const CHUNKS_BASE_URL = DATA_BASE_URL;
const MAX_RENDERED_ROWS = 200;

const state = {
  index: null,
  chunkFile: '',
  chunkRecords: [],
  ticket: '',
  search: '',
  sort: 'asc',
  allTickets: [],
  chunkCache: new Map(),
};

const appEl = document.querySelector('#app');
const chunkFilterEl = document.querySelector('#chunk-filter');
const ticketFilterEl = document.querySelector('#ticket-filter');
const searchInputEl = document.querySelector('#search-input');
const sortOrderEl = document.querySelector('#sort-order');
const resetButtonEl = document.querySelector('#reset-button');
const summaryTextEl = document.querySelector('#summary-text');
const metricTotalEl = document.querySelector('#metric-total');
const metricTicketsEl = document.querySelector('#metric-tickets');
const metricModeEl = document.querySelector('#metric-mode');
const template = document.querySelector('#question-card-template');

function sortTickets(a, b) {
  return state.sort === 'asc' ? a - b : b - a;
}

function currentChunkMeta() {
  if (!state.index) {
    return null;
  }
  return state.index.chunks.find((chunk) => chunk.file === state.chunkFile) || null;
}

function buildAllTickets(index) {
  const tickets = [];
  for (const chunk of index.chunks) {
    for (let ticket = chunk.start_ticket; ticket <= chunk.end_ticket; ticket += 1) {
      tickets.push(ticket);
    }
  }
  return tickets;
}

function findChunkForTicket(ticketNumber) {
  if (!state.index) {
    return null;
  }

  return state.index.chunks.find(
    (chunk) => ticketNumber >= chunk.start_ticket && ticketNumber <= chunk.end_ticket,
  ) || null;
}

function filteredRecords() {
  const query = state.search.trim().toLowerCase();
  return state.chunkRecords.filter((row) => {
    const byTicket = state.ticket === 'all' || String(row.ticket) === state.ticket;
    const haystack = `${row.question}\n${row.correct_answer}`.toLowerCase();
    const byQuery = !query || haystack.includes(query);
    return byTicket && byQuery;
  });
}

function groupedRecords(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.ticket)) {
      groups.set(row.ticket, []);
    }
    groups.get(row.ticket).push(row);
  }

  const tickets = [...groups.keys()].sort(sortTickets);
  return tickets.map((ticket) => ({
    ticket,
    questions: groups.get(ticket).slice().sort((a, b) => a.question_number - b.question_number),
  }));
}

function renderMetrics() {
  if (!state.index) {
    metricTotalEl.textContent = '0';
    metricTicketsEl.textContent = '0';
    metricModeEl.textContent = 'Чанки';
    return;
  }

  metricTotalEl.textContent = state.index.total_records.toLocaleString('ru-RU');
  metricTicketsEl.textContent = state.index.total_tickets.toLocaleString('ru-RU');
  metricModeEl.textContent = `GitHub Pages / ${state.index.tickets_per_file} билетов в файле`;
}

function renderChunkOptions() {
  const chunks = state.index ? state.index.chunks : [];
  chunkFilterEl.innerHTML = '';

  for (const chunk of chunks) {
    const option = document.createElement('option');
    option.value = chunk.file;
    option.textContent = `${chunk.start_ticket}-${chunk.end_ticket}`;
    chunkFilterEl.append(option);
  }

  if (!chunks.length) {
    state.chunkFile = '';
    return;
  }

  const chunkExists = chunks.some((chunk) => chunk.file === state.chunkFile);
  state.chunkFile = chunkExists ? state.chunkFile : chunks[0].file;
  chunkFilterEl.value = state.chunkFile;
}

function renderTicketOptions() {
  const chunkMeta = currentChunkMeta();
  const defaultTicket = chunkMeta ? String(chunkMeta.start_ticket) : 'all';

  ticketFilterEl.innerHTML = '';

  const allOption = document.createElement('option');
  allOption.value = 'all';
  allOption.textContent = chunkMeta
    ? `Все билеты диапазона ${chunkMeta.start_ticket}-${chunkMeta.end_ticket}`
    : 'Все билеты диапазона';
  ticketFilterEl.append(allOption);

  const fragment = document.createDocumentFragment();
  for (const ticket of state.allTickets) {
    const option = document.createElement('option');
    option.value = String(ticket);
    option.textContent = `Билет ${ticket}`;
    fragment.append(option);
  }
  ticketFilterEl.append(fragment);

  const hasSelectedTicket = state.ticket === 'all'
    || state.allTickets.some((ticket) => String(ticket) === state.ticket);
  state.ticket = hasSelectedTicket ? state.ticket : defaultTicket;
  ticketFilterEl.value = state.ticket;
}

function createQuestionCard(row) {
  const fragment = template.content.cloneNode(true);
  fragment.querySelector('.ticket-chip').textContent = `Билет ${row.ticket}`;
  fragment.querySelector('.question-chip').textContent = `Вопрос ${row.question_number}`;
  fragment.querySelector('.question-text').textContent = row.question;
  fragment.querySelector('.answer-text').textContent = row.correct_answer;
  return fragment;
}

function renderContent() {
  const chunkMeta = currentChunkMeta();
  const rows = filteredRecords();
  const limitedRows = state.ticket === 'all' ? rows.slice(0, MAX_RENDERED_ROWS) : rows;
  const groups = groupedRecords(limitedRows);

  if (!chunkMeta) {
    appEl.innerHTML = '<div class="loading-card">Загрузка диапазона...</div>';
    summaryTextEl.textContent = 'Подготовка данных...';
    return;
  }

  if (state.ticket === 'all' && rows.length > MAX_RENDERED_ROWS) {
    summaryTextEl.textContent = `Диапазон ${chunkMeta.start_ticket}-${chunkMeta.end_ticket}. Найдено ${rows.length.toLocaleString('ru-RU')} вопросов, показаны первые ${MAX_RENDERED_ROWS}.`;
  } else if (state.ticket === 'all') {
    summaryTextEl.textContent = `Диапазон ${chunkMeta.start_ticket}-${chunkMeta.end_ticket}. Показано ${rows.length.toLocaleString('ru-RU')} вопросов.`;
  } else {
    summaryTextEl.textContent = `Билет ${state.ticket}. Показано ${rows.length.toLocaleString('ru-RU')} вопросов из диапазона ${chunkMeta.start_ticket}-${chunkMeta.end_ticket}.`;
  }

  if (!rows.length) {
    appEl.innerHTML = '<div class="empty-card">Ничего не найдено. Попробуйте выбрать другой билет, диапазон или изменить текст поиска.</div>';
    return;
  }

  appEl.innerHTML = '';
  for (const group of groups) {
    const section = document.createElement('section');
    section.className = 'ticket-section';

    const header = document.createElement('div');
    header.className = 'ticket-header';
    header.innerHTML = `
      <h2>Билет ${group.ticket}</h2>
      <div class="ticket-meta">${group.questions.length} вопросов</div>
    `;

    const grid = document.createElement('div');
    grid.className = 'question-grid';
    for (const row of group.questions) {
      grid.append(createQuestionCard(row));
    }

    section.append(header, grid);
    appEl.append(section);
  }
}

function setLoadingState(message) {
  appEl.innerHTML = `<div class="loading-card">${message}</div>`;
  summaryTextEl.textContent = message;
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

async function loadChunk(chunkFile, resetTicket = true) {
  if (!chunkFile) {
    return;
  }

  state.chunkFile = chunkFile;
  const chunkMeta = currentChunkMeta();
  const loadingLabel = chunkMeta
    ? `Загрузка диапазона ${chunkMeta.start_ticket}-${chunkMeta.end_ticket}...`
    : 'Загрузка диапазона...';

  setLoadingState(loadingLabel);

  let payload = state.chunkCache.get(chunkFile);
  if (!payload) {
    payload = await fetchJson(`${CHUNKS_BASE_URL}${chunkFile}`);
    if (!Array.isArray(payload)) {
      throw new Error('Файл чанка имеет неожиданный формат');
    }
    state.chunkCache.set(chunkFile, payload);
  }

  state.chunkRecords = payload;
  if (resetTicket) {
    state.ticket = '';
  }

  chunkFilterEl.value = chunkFile;
  renderTicketOptions();
  renderContent();
}

async function handleTicketChange(nextValue) {
  if (nextValue === 'all') {
    state.ticket = 'all';
    renderTicketOptions();
    renderContent();
    return;
  }

  const ticketNumber = Number(nextValue);
  if (!Number.isFinite(ticketNumber)) {
    return;
  }

  const targetChunk = findChunkForTicket(ticketNumber);
  state.ticket = String(ticketNumber);

  if (targetChunk && targetChunk.file !== state.chunkFile) {
    await loadChunk(targetChunk.file, false);
    return;
  }

  renderTicketOptions();
  renderContent();
}

function bindEvents() {
  chunkFilterEl.addEventListener('change', async () => {
    try {
      await loadChunk(chunkFilterEl.value, true);
    } catch (error) {
      showError(error);
    }
  });

  ticketFilterEl.addEventListener('change', async () => {
    try {
      await handleTicketChange(ticketFilterEl.value);
    } catch (error) {
      showError(error);
    }
  });

  searchInputEl.addEventListener('input', () => {
    state.search = searchInputEl.value;
    renderContent();
  });

  sortOrderEl.addEventListener('change', () => {
    state.sort = sortOrderEl.value;
    renderContent();
  });

  resetButtonEl.addEventListener('click', () => {
    state.search = '';
    state.sort = 'asc';
    state.ticket = '';
    searchInputEl.value = '';
    sortOrderEl.value = 'asc';
    renderTicketOptions();
    renderContent();
  });
}

function showError(error) {
  appEl.innerHTML = `
    <div class="error-card">
      Не удалось загрузить данные из <code>${INDEX_URL}</code> или файлов чанков.<br>
      Убедитесь, что GitHub Pages опубликован из папки <code>docs</code> или локально запущен сервер.
      <br><br>
      Детали: <code>${String(error.message || error)}</code>
    </div>
  `;
  summaryTextEl.textContent = 'Ошибка загрузки данных.';
  metricTotalEl.textContent = '0';
  metricTicketsEl.textContent = '0';
  metricModeEl.textContent = 'Чанки';
}

async function loadData() {
  try {
    state.index = await fetchJson(INDEX_URL);
    if (!state.index || !Array.isArray(state.index.chunks)) {
      throw new Error('index.json имеет неожиданный формат');
    }

    state.allTickets = buildAllTickets(state.index);
    renderMetrics();
    renderChunkOptions();
    await loadChunk(state.chunkFile, true);
  } catch (error) {
    showError(error);
  }
}

bindEvents();
loadData();
