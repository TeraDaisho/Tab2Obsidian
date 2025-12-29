// Save options to chrome.storage
const saveOptions = () => {
  const provider = document.getElementById('provider').value;
  const apiKey = document.getElementById('apiKey').value;
  const apiEndpoint = document.getElementById('apiEndpoint').value;
  const geminiModel = document.getElementById('geminiModel').value;
  const openaiModel = document.getElementById('openaiModel').value;
  const vaultName = document.getElementById('vaultName').value;
  const folderName = document.getElementById('folderName').value;
  const customPrompt = document.getElementById('customPrompt').value;

  chrome.storage.sync.set(
    { provider, apiKey, apiEndpoint, geminiModel, openaiModel, vaultName, folderName, customPrompt },
    () => {
      const status = document.getElementById('status');
      status.textContent = 'Options saved.';
      setTimeout(() => {
        status.textContent = '';
      }, 3000);
    }
  );
};

// Restores select box and checkbox state using the preferences
// stored in chrome.storage.
const restoreOptions = () => {
  const defaultPrompt = `以下のテキストを分析し、Markdown形式で要約を出力してください。
  
  Format:
  ### 【要約】
  (3行程度の要約)
  
  ### 【辛口（批判的視点）】
  (批判的な分析、懸念点)
  
  ### 【甘口（肯定的視点）】
  (肯定的な分析、メリット)
  
  ### 【教育利用の可能性】
  (高校教育、学校運営、またはICTサポートへの活用アイデア)`;

  chrome.storage.sync.get(
    {
      provider: 'gemini',
      apiKey: '',
      apiEndpoint: 'https://api.openai.com/v1/chat/completions',
      geminiModel: 'gemini-1.5-flash',
      openaiModel: 'gpt-4o',
      vaultName: '',
      folderName: '',
      customPrompt: defaultPrompt
    },
    (items) => {
      document.getElementById('provider').value = items.provider;
      document.getElementById('apiKey').value = items.apiKey;
      document.getElementById('apiEndpoint').value = items.apiEndpoint;

      // Restore specific model selections
      // If the saved value is not in the default list (e.g. was fetched), add it temporarily or rely on fetch
      // For simplicity, we just set the value. If it doesn't exist in option list, it might be blank. 
      // Ideally we should persist the whole list or fetch on load? 
      // Let's just set the value. If it's custom/old, it might behave oddly if not in DOM.
      // We'll trust the user to hit refresh if needed, but we can try to add it if missing.
      setSelectOption(document.getElementById('geminiModel'), items.geminiModel);
      setSelectOption(document.getElementById('openaiModel'), items.openaiModel);

      document.getElementById('vaultName').value = items.vaultName;
      document.getElementById('folderName').value = items.folderName;
      document.getElementById('customPrompt').value = items.customPrompt;

      updateUIState();
    }
  );
};

const setSelectOption = (selectElement, value) => {
  // Check if value exists
  let exists = false;
  for (let i = 0; i < selectElement.options.length; i++) {
    if (selectElement.options[i].value === value) {
      selectElement.value = value;
      exists = true;
      break;
    }
  }
  // If not exists, create it (so saved setting isn't lost visually)
  if (!exists && value) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value + " (Saved)";
    selectElement.appendChild(option);
    selectElement.value = value;
  }
};

// Toggles API Endpoint visibility based on provider
const updateUIState = () => {
  const provider = document.getElementById('provider').value;
  const apiEndpointContainer = document.getElementById('apiEndpoint').parentElement;

  // Model Groups
  const geminiGroup = document.getElementById('geminiModelGroup');
  const openaiGroup = document.getElementById('openaiModelGroup');

  if (provider === 'gemini') {
    apiEndpointContainer.style.display = 'none';
    geminiGroup.style.display = 'block';
    openaiGroup.style.display = 'none';
  } else {
    apiEndpointContainer.style.display = 'block';
    geminiGroup.style.display = 'none';
    openaiGroup.style.display = 'block';
  }
};

const fetchGeminiModels = async () => {
  await fetchModelsInternal('gemini');
};

const fetchOpenAIModels = async () => {
  await fetchModelsInternal('openai');
};

const fetchModelsInternal = async (targetProvider) => {
  const apiKey = document.getElementById('apiKey').value;
  const status = document.getElementById('status');
  const modelSelect = targetProvider === 'gemini' ? document.getElementById('geminiModel') : document.getElementById('openaiModel');

  if (!apiKey) {
    status.textContent = 'API Key is required to fetch models.';
    status.style.color = 'red';
    return;
  }

  status.textContent = `Fetching ${targetProvider} models...`;
  status.style.color = 'blue';

  try {
    let models = [];

    if (targetProvider === 'gemini') {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
      if (!response.ok) throw new Error(response.statusText);
      const data = await response.json();
      if (data.models) {
        models = data.models.filter(m => m.supportedGenerationMethods && m.supportedGenerationMethods.includes('generateContent'))
          .map(m => ({ id: m.name.replace('models/', ''), name: `${m.name.replace('models/', '')} (${m.displayName})` }));
      }
    } else {
      // OpenAI
      // Try to deduce base URL from Endpoint input
      let endpoint = document.getElementById('apiEndpoint').value;
      // Remove /chat/completions suffix if present to get base url
      // e.g. https://api.openai.com/v1/chat/completions -> https://api.openai.com/v1/models
      let baseUrl = endpoint.replace(/\/chat\/completions\/?$/, '');
      // Append /models
      let modelsUrl = `${baseUrl}/models`;

      const response = await fetch(modelsUrl, {
        headers: {
          'Authorization': `Bearer ${apiKey}`
        }
      });

      if (!response.ok) throw new Error(response.statusText);
      const data = await response.json();
      if (data.data) {
        models = data.data.map(m => ({ id: m.id, name: m.id }));
      }
    }

    if (models.length === 0) throw new Error('No models found');

    // Capture current selection
    const currentSelection = modelSelect.value;
    modelSelect.innerHTML = '';

    models.forEach(m => {
      const option = document.createElement('option');
      option.value = m.id;
      option.textContent = m.name;
      modelSelect.appendChild(option);
    });

    // Restore selection if exists
    setSelectOption(modelSelect, currentSelection);

    status.textContent = 'Models updated!';
    status.style.color = 'green';
    setTimeout(() => { status.textContent = ''; }, 3000);

  } catch (e) {
    console.error(e);
    status.textContent = `Error: ${e.message}`;
    status.style.color = 'red';
  }
};

document.addEventListener('DOMContentLoaded', restoreOptions);
document.getElementById('save').addEventListener('click', saveOptions);
document.getElementById('provider').addEventListener('change', updateUIState);
document.getElementById('refreshGeminiModels').addEventListener('click', fetchGeminiModels);
document.getElementById('refreshOpenAIModels').addEventListener('click', fetchOpenAIModels);
