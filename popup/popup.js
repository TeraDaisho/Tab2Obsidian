document.addEventListener('DOMContentLoaded', async () => {
    const tabsList = document.getElementById('tabs-list');
    const analyzeBtn = document.getElementById('analyzeBtn');
    const quickSaveBtn = document.getElementById('quickSaveBtn');
    const openOptionsBtn = document.getElementById('openOptions');
    const toggleSelectBtn = document.getElementById('toggleSelect');
    const progressContainer = document.getElementById('progress-container');
    const progressBarFill = document.getElementById('progress-bar-fill');
    const statusText = document.getElementById('status-text');

    // Open Options Page
    openOptionsBtn.addEventListener('click', () => {
        if (chrome.runtime.openOptionsPage) {
            chrome.runtime.openOptionsPage();
        } else {
            window.open(chrome.runtime.getURL('options/options.html'));
        }
    });

    // Fetch Tabs
    const tabs = await chrome.tabs.query({ currentWindow: true });

    tabs.forEach(tab => {
        // Skip empty or special tabs if needed
        if (!tab.url || tab.url.startsWith('chrome://')) return;

        const div = document.createElement('div');
        div.className = 'tab-item';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.id = `tab-${tab.id}`;
        checkbox.value = tab.id;
        checkbox.checked = true; // Default all selected

        const label = document.createElement('label');
        label.htmlFor = `tab-${tab.id}`;
        label.textContent = tab.title;
        label.title = tab.title; // Tooltip

        div.appendChild(checkbox);
        div.appendChild(label);
        tabsList.appendChild(div);
    });

    // Toggle Select All Logic
    toggleSelectBtn.addEventListener('click', () => {
        const checkboxes = tabsList.querySelectorAll('input[type="checkbox"]');
        const anyChecked = Array.from(checkboxes).some(box => box.checked);

        // If any are checked, deselect all. If none are checked, select all.
        const targetState = !anyChecked;

        checkboxes.forEach(box => box.checked = targetState);
        toggleSelectBtn.textContent = targetState ? '全解除' : '全選択';
    });

    const getSelectedTabIds = () => {
        const checkboxes = tabsList.querySelectorAll('input[type="checkbox"]:checked');
        return Array.from(checkboxes).map(box => parseInt(box.value));
    };

    // Handle Quick Save
    quickSaveBtn.addEventListener('click', () => {
        const selectedTabIds = getSelectedTabIds();
        if (selectedTabIds.length === 0) return alert('タブが選択されていません。');

        chrome.runtime.sendMessage({
            action: 'quickSave',
            tabIds: selectedTabIds
        });
        window.close(); // Close popup immediately for quick save
    });

    // Handle AI Analysis
    analyzeBtn.addEventListener('click', () => {
        const selectedTabIds = getSelectedTabIds();
        if (selectedTabIds.length === 0) return alert('タブが選択されていません。');

        // Show loading UI
        progressContainer.classList.remove('hidden');
        analyzeBtn.disabled = true;
        quickSaveBtn.disabled = true;
        statusText.textContent = '分析を開始します...';

        // Send message to background
        chrome.runtime.sendMessage({
            action: 'analyze',
            tabIds: selectedTabIds
        });
    });

    // Listen for progress updates
    chrome.runtime.onMessage.addListener((message) => {
        if (message.action === 'progress') {
            const { current, total, status } = message;
            const percent = (current / total) * 100;
            progressBarFill.style.width = `${percent}%`;
            statusText.textContent = status || `${current}/${total} 分析中...`;

            if (current === total) {
                statusText.textContent = '完了！Obsidianを開きます...';
                setTimeout(() => window.close(), 1000);
            }
        } else if (message.action === 'error') {
            statusText.textContent = `エラー: ${message.message}`;
            statusText.style.color = 'red';
            analyzeBtn.disabled = false;
            quickSaveBtn.disabled = false;
        }
    });
});
