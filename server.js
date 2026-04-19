const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ==================== 設定 ====================
const PORT = 8081;
const SALES_DATA_FILE = path.join(__dirname, 'sales_data.json');

// ==================== 資料處理 ====================
function loadJSON(filePath, defaultData) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (e) { console.error('載入失敗:', filePath, e); }
  return defaultData;
}

function saveJSON(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

// ==================== 取得當前結算區間 ====================
function getCurrentPeriod() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  
  let startDate, endDate, periodKey;
  
  if (day >= 15) {
    // 15號開始到隔月14號
    startDate = new Date(year, month, 15);
    endDate = new Date(year, month + 1, 14);
    periodKey = `${year}-${String(month + 1).padStart(2, '0')}`;
  } else {
    // 上個月的15號到這個月14號
    startDate = new Date(year, month - 1, 15);
    endDate = new Date(year, month, 14);
    periodKey = `${year}-${String(month).padStart(2, '0')}`;
  }
  
  return {
    startDate: startDate.toISOString().split('T')[0],
    endDate: endDate.toISOString().split('T')[0],
    periodKey,
    displayName: `${startDate.getMonth() + 1}月${startDate.getDate()}日 - ${endDate.getMonth() + 1}月${endDate.getDate()}日`
  };
}

// ==================== 初始化資料 ====================
function initData() {
  return {
    members: [
      { id: 's001', name: '業務員A' },
      { id: 's002', name: '業務員B' },
      { id: 's003', name: '業務員C' }
    ],
    logs: []
  };
}

// ==================== API 處理 ====================
function handleAPI(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;
  
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');
  
  let data = loadJSON(SALES_DATA_FILE, initData());
  
  // 取得成員列表
  if (pathname === '/api/members' && req.method === 'GET') {
    res.end(JSON.stringify(data.members));
    return;
  }
  
  // 取得当期資料
  if (pathname === '/api/current-period' && req.method === 'GET') {
    const period = getCurrentPeriod();
    const periodLogs = data.logs.filter(log => log.periodKey === period.periodKey);
    const memberScores = data.members.map(member => {
      const memberLogs = periodLogs.filter(log => log.memberId === member.id);
      let score = 0;
      const details = [];
      
      memberLogs.forEach(log => {
        if (log.type === 'activity') {
          score += log.points;
          details.push(`✅ ${log.date}: ${log.description} (+${log.points}分)`);
        } else if (log.type === 'guest') {
          score += log.count;
          details.push(`👥 ${log.date}: 帶來${log.count}位來賓 (+${log.count}分)`);
        } else if (log.type === 'insurance') {
          score += log.count * 3;
          details.push(`📋 ${log.date}: 報件${log.count}件 (+${log.count * 3}分)`);
        }
      });
      
      return {
        ...member,
        totalScore: score,
        details
      };
    });
    
    res.end(JSON.stringify({
      period,
      members: memberScores
    }));
    return;
  }
  
  // 新增記錄
  if (pathname === '/api/log' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const log = JSON.parse(body);
        log.id = crypto.randomUUID();
        log.date = new Date().toISOString().split('T')[0];
        log.periodKey = getCurrentPeriod().periodKey;
        
        data.logs.push(log);
        saveJSON(SALES_DATA_FILE, data);
        
        res.end(JSON.stringify({ success: true, log }));
      } catch (e) {
        res.end(JSON.stringify({ success: false, error: e.message }));
      }
      return;
    });
    return;
  }
  
  // 新增/編輯成員
  if (pathname === '/api/members' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const member = JSON.parse(body);
        if (!member.id) {
          member.id = 's' + String(data.members.length + 1).padStart(3, '0');
          data.members.push(member);
        } else {
          const index = data.members.findIndex(m => m.id === member.id);
          if (index >= 0) data.members[index] = member;
        }
        saveJSON(SALES_DATA_FILE, data);
        res.end(JSON.stringify({ success: true, member }));
      } catch (e) {
        res.end(JSON.stringify({ success: false, error: e.message }));
      }
      return;
    });
    return;
  }
  
  res.writeHead(404);
  res.end('Not Found');
}

// ==================== 靜態文件 ====================
function serveFile(res, filePath, contentType) {
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not Found'); return; }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}

// ==================== 主伺服器 ====================
const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;
  
  // API
  if (pathname.startsWith('/api/')) {
    handleAPI(req, res);
    return;
  }
  
  // 靜態文件
  if (pathname === '/' || pathname === '/index.html') {
    serveFile(res, path.join(__dirname, 'public', 'index.html'), 'text/html; charset=utf-8');
    return;
  }
  
  serveFile(res, path.join(__dirname, 'public', pathname), 'text/html; charset=utf-8');
});

server.listen(PORT, () => {
  console.log(`業務員日誌系統啟動！`);
  console.log(`📱 請用瀏覽器開啟：http://localhost:${PORT}`);
});
