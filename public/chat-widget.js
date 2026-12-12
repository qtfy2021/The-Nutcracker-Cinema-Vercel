/* Chat widget JS - injected into original HTML pages */
(function() {
  var botAvatarUrl = '/assets/bot.png';
  var userAvatarUrl = '/assets/user.png';
  var chatOpen = false;
  var messages = [];
  var loading = false;

  function createWidget() {
    var toggle = document.createElement('button');
    toggle.className = 'chat-toggle';
    toggle.id = 'chatToggle';
    toggle.title = 'Ask the Guide';
    toggle.textContent = '💬';
    toggle.onclick = toggleChat;

    var panel = document.createElement('div');
    panel.className = 'chat-panel';
    panel.id = 'chatPanel';
    panel.innerHTML =
      '<div class="chat-header">' +
        '<img src="' + botAvatarUrl + '" alt="">' +
        '<div><b>RBO Cinema Guide</b><span>AI assistant</span></div>' +
        '<button class="close-btn" onclick="document.getElementById(\'chatPanel\').classList.remove(\'open\');document.getElementById(\'chatToggle\').textContent=\'💬\'">×</button>' +
      '</div>' +
      '<div class="chat-body" id="chatBody">' +
        '<div class="chat-msg">' +
          '<div class="avatar"><img src="' + botAvatarUrl + '" alt=""></div>' +
          '<div class="bubble">Hi, I\'m the RBO Cinema Guide, an AI assistant that recommends productions showing in cinemas and finds screenings near you. I can\'t book tickets, but I\'ll link you to the cinema.<br><br>Try asking:<br>- Which production suits me?<br>- How long is it?<br>- Where can I watch it?</div>' +
        '</div>' +
      '</div>' +
      '<div class="chat-input-area">' +
        '<textarea id="chatInput" placeholder="Ask about a production or screening" rows="1"></textarea>' +
        '<button id="chatSend">➤</button>' +
      '</div>';

    document.body.appendChild(toggle);
    document.body.appendChild(panel);

    var input = document.getElementById('chatInput');
    var sendBtn = document.getElementById('chatSend');

    input.addEventListener('keydown', function(e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendChat();
      }
    });
    sendBtn.addEventListener('click', sendChat);
  }

  function toggleChat() {
    var panel = document.getElementById('chatPanel');
    var toggle = document.getElementById('chatToggle');
    chatOpen = !chatOpen;
    if (chatOpen) {
      panel.classList.add('open');
      toggle.textContent = '×';
    } else {
      panel.classList.remove('open');
      toggle.textContent = '💬';
    }
  }

  function escapeHtml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function scrollToBottom() {
    var body = document.getElementById('chatBody');
    if (body) body.scrollTop = body.scrollHeight;
  }

  function sendChat() {
    var input = document.getElementById('chatInput');
    var text = input.value.trim();
    if (!text || loading) return;

    input.value = '';
    messages.push({ role: 'user', content: text });

    var body = document.getElementById('chatBody');
    var userMsg = document.createElement('div');
    userMsg.className = 'chat-msg user';
    userMsg.innerHTML = '<div class="bubble">' + escapeHtml(text) + '</div>';
    body.appendChild(userMsg);
    scrollToBottom();

    loading = true;
    var loadMsg = document.createElement('div');
    loadMsg.className = 'chat-msg';
    loadMsg.id = 'loadingMsg';
    loadMsg.innerHTML = '<div class="avatar"><img src="' + botAvatarUrl + '" alt=""></div><div class="bubble">Checking the guide…</div>';
    body.appendChild(loadMsg);
    scrollToBottom();

    fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: messages.map(function(m) { return { role: m.role, content: m.content }; }) })
    }).then(function(r) { return r.json(); }).then(function(data) {
      var lm = document.getElementById('loadingMsg');
      if (lm) lm.remove();
      var reply = data.reply || 'Sorry, I could not process your request.';
      messages.push({ role: 'assistant', content: reply });
      var botMsg = document.createElement('div');
      botMsg.className = 'chat-msg';
      botMsg.innerHTML = '<div class="avatar"><img src="' + botAvatarUrl + '" alt=""></div><div class="bubble">' + escapeHtml(reply).replace(/\n/g, '<br>') + '</div>';
      body.appendChild(botMsg);
      scrollToBottom();
    }).catch(function() {
      var lm = document.getElementById('loadingMsg');
      if (lm) lm.remove();
      var errMsg = document.createElement('div');
      errMsg.className = 'chat-msg';
      errMsg.innerHTML = '<div class="avatar"><img src="' + botAvatarUrl + '" alt=""></div><div class="bubble">Sorry, I could not connect. Please try again.</div>';
      body.appendChild(errMsg);
      scrollToBottom();
    }).finally(function() {
      loading = false;
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', createWidget);
  } else {
    createWidget();
  }
})();