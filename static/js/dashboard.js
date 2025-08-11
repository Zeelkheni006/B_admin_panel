let userData = {};
let deleteRequestsData = {};
let topUsersData = {};
let currentSection = 'enabled';

// API endpoints
async function fetchUserData() {
    const response = await fetch('https://b.phoniximpex.com/iap-data');
    const data = await response.json();
    return data;
}

async function fetchDeleteRequestsData() {
    const response = await fetch('https://b.phoniximpex.com/deleted-users');
    const data = await response.json();
    return data;
}

async function fetchTopUsersData() {
    const response = await fetch('/top-users');
    const data = await response.json();
    return data;
}

function switchSection(section) {
    currentSection = section;
    
    // Update button states
    document.querySelectorAll('.toggle-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    event.target.classList.add('active');
    
    // Show/hide sections
    document.querySelectorAll('.section').forEach(sec => {
        sec.classList.remove('active');
    });
    document.getElementById(`${section}-section`).classList.add('active');
    
    updateStats();
}

function updateStats() {
    const disabled = Object.values(userData).filter(user => user.disabled);
    const enabled = Object.values(userData).filter(user => !user.disabled);
    const deleteRequests = Object.values(deleteRequestsData);
    const topUsers = topUsersData.users || [];
    
    let sectionLabel = '';
    let currentUsers = [];
    
    switch(currentSection) {
        case 'disabled':
            sectionLabel = 'Disabled';
            currentUsers = disabled;
            break;
        case 'enabled':
            sectionLabel = 'Enabled';
            currentUsers = enabled;
            break;
        case 'deleteRequests':
            sectionLabel = 'Delete Requests';
            currentUsers = deleteRequests;
            break;
        case 'topUsers':
            sectionLabel = 'Top Users';
            currentUsers = topUsers;
            break;
    }
    
    let statsHTML = `
        <div class="stat-card">
            <div class="stat-number">${currentUsers.length}</div>
            <div class="stat-label">${sectionLabel} Users</div>
        </div>
    `;
    
    if (currentSection === 'topUsers') {
        const totalBTC = topUsers.reduce((sum, user) => sum + (user.btcBalance || 0), 0);
        const totalCoins = topUsers.reduce((sum, user) => sum + (user.coinBalance || 0), 0);
        
        statsHTML += `
            <div class="stat-card">
                <div class="stat-number">${totalBTC.toFixed(4)}</div>
                <div class="stat-label">Total BTC Balance</div>
            </div>
            <div class="stat-card">
                <div class="stat-number">${totalCoins.toLocaleString()}</div>
                <div class="stat-label">Total Coin Balance</div>
            </div>
        `;
    } else {
        let totalIAP = 0;
        let totalRevenue = 0;
        
        if (currentSection !== 'deleteRequests') {
            currentUsers.forEach(user => {
                if (user.iap) {
                    totalIAP += user.iap.length;
                    user.iap.forEach(item => {
                        const price = item.price.replace(/[^\d.,]/g, '').replace(',', '.');
                        const numericPrice = parseFloat(price) || 0;
                        totalRevenue += numericPrice;
                    });
                }
            });
        }
        
        statsHTML += `
            <div class="stat-card">
                <div class="stat-number">${totalIAP}</div>
                <div class="stat-label">Total IAP Items</div>
            </div>
            <div class="stat-card">
                <div class="stat-number">${totalRevenue.toFixed(2)}</div>
                <div class="stat-label">Estimated Revenue</div>
            </div>
        `;
    }
    
    statsHTML += `
        <div class="stat-card">
            <div class="stat-number">${Object.keys(userData).length + Object.keys(deleteRequestsData).length + (topUsersData.users ? topUsersData.users.length : 0)}</div>
            <div class="stat-label">Total Users</div>
        </div>
    `;
    
    document.getElementById('stats').innerHTML = statsHTML;
}

function renderUsers(users, containerId) {
    const container = document.getElementById(containerId);
    const userEntries = Object.entries(users).filter(([id, user]) => 
        containerId === 'disabled-users' ? user.disabled : !user.disabled
    );
    
    const usersHTML = userEntries.map(([userId, user]) => `
        <div class="user-card">
            <div class="user-header">
                <div class="user-id" onclick="copyUserId(event, '${userId}')">${userId}
                    <div class="copy-feedback">Copied!</div>
                </div>
                <div class="status-badge ${user.disabled ? 'status-disabled' : 'status-enabled'}">
                    ${user.disabled ? 'Disabled' : 'Enabled'}
                </div>
            </div>
            <div class="user-email">${user.email}</div>
            <div class="iap-section">
                <div class="iap-header">
                    In-App Purchases 
                    <span class="iap-count">${user.iap.length}</span>
                </div>
                    <div class="iap-items collapsed">
                        ${user.iap.map(item => `
                            <div class="iap-item">
                                <div class="iap-name">${item.productName}</div>
                                <div class="iap-description">${item.description}</div>
                                <div class="iap-details">
                                    <div class="iap-price">${item.price}</div>
                                    ${item.earnCoin > 0 ? `<div class="iap-coins">${item.earnCoin} coins</div>` : ''}
                                </div>
                            </div>
                        `).join('')}
                    </div>
                    ${user.iap.length > 2 ? `<button class="expand-btn" onclick="toggleExpand(this)">Expand</button>` : ''}
            </div>
        </div>
    `).join('');
    
    container.innerHTML = usersHTML;
}

function renderDeleteRequests(deleteUsers, containerId) {
    const container = document.getElementById(containerId);
    const userEntries = Object.entries(deleteUsers);
    
    const usersHTML = userEntries.map(([userId, user]) => `
        <div class="user-card">
            <div class="user-header">
                <div class="user-id" onclick="copyUserId(event, '${userId}')">${userId}
                    <div class="copy-feedback">Copied!</div>
                </div>
                <div class="status-badge ${user.disabled ? 'status-disabled' : 'status-enabled'}">
                    ${user.disabled ? 'Disabled' : 'Enabled'}
                </div>
            </div>
            <div class="user-email">${user.email}</div>
            <div class="delete-request-info">
                <div class="delete-info-row">
                    <span class="delete-info-label">Name:</span>
                    <span class="delete-info-value">${user.deleteAccount.name}</span>
                </div>
                <div class="delete-info-row">
                    <span class="delete-info-label">Requested Date:</span>
                    <span class="delete-info-value">${user.deleteAccount.requestedAt}</span>
                </div>
                <div class="delete-info-row">
                    <span class="delete-info-label">Delete After Days:</span>
                    <span class="days-remaining">${user.deleteAccount.deleteAfterDays} days</span>
                </div>
            </div>
        </div>
    `).join('');
    
    container.innerHTML = usersHTML;
}

function renderTopUsers(users) {
    const container = document.getElementById('top-users-grid');
    
    if (!users || users.length === 0) {
        container.innerHTML = '<div class="no-data">No top users data available</div>';
        return;
    }
    
    const usersHTML = users.map((user, index) => `
        <div class="user-card">
            <div class="user-header">
                <div class="user-rank">#${index + 1}</div>
                <div class="status-badge ${user.is_disabled ? 'status-disabled' : 'status-enabled'}">
                    ${user.is_disabled ? 'Disabled' : 'Enabled'}
                </div>
            </div>
            <div class="user-email">${user.email}</div>
            <div class="user-details">
                <div class="detail-row">
                    <span class="label">BTC Balance:</span>
                    <span class="value">${user.btcBalance.toFixed(8)} BTC</span>
                </div>
                <div class="detail-row">
                    <span class="label">Coin Balance:</span>
                    <span class="value">${user.coinBalance.toLocaleString()} coins</span>
                </div>
                <div class="detail-row">
                    <span class="label">Created:</span>
                    <span class="value">${user.createdAt}</span>
                </div>
                <div class="detail-row">
                    <span class="label">UID:</span>
                    <span class="value user-id" onclick="copyUserId(event, '${user.uid}')">${user.uid}
                        <div class="copy-feedback">Copied!</div>
                    </span>
                </div>
            </div>
        </div>
    `).join('');
    
    container.innerHTML = usersHTML;
}

async function initializeDashboard() {
    try {
        document.getElementById('loading').style.display = 'block';
        document.getElementById('error').style.display = 'none';
        
        // Fetch all datasets
        const [userDataResponse, deleteRequestsResponse, topUsersResponse] = await Promise.all([
            fetchUserData(),
            fetchDeleteRequestsData(),
            fetchTopUsersData()
        ]);
        
        userData = userDataResponse;
        deleteRequestsData = deleteRequestsResponse;
        topUsersData = topUsersResponse;
        
        document.getElementById('loading').style.display = 'none';
        
        // Render all sections
        renderUsers(userData, 'disabled-users');
        renderUsers(userData, 'enabled-users');
        renderDeleteRequests(deleteRequestsData, 'delete-requests-users');
        renderTopUsers(topUsersData.users || []);
        updateStats();
        
    } catch (error) {
        document.getElementById('loading').style.display = 'none';
        document.getElementById('error').style.display = 'block';
        document.getElementById('error').innerHTML = `
            Failed to load user data from API.<br>
            <small>Error: ${error.message}</small>
        `;
        console.error('Error loading user data:', error);
    }
}

// Initialize dashboard when page loads
document.addEventListener('DOMContentLoaded', initializeDashboard);
