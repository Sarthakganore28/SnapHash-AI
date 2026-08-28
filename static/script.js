document.addEventListener("DOMContentLoaded", () => {
    // Initialize UI elements and animations
    initializeUI()
  
    // Form handling
    setupFormHandling()
  
    // Navigation and scroll effects
    setupScrollEffects()
  
    // Interactive elements
    setupInteractiveElements()
  
    // Copy functionality
    setupCopyFunctionality()
  
    // Image upload preview
    setupImageUpload()

    // ✅ Logout button handler
    setupLogoutButton()
})

function setupLogoutButton() {
    const logoutBtn = document.getElementById("logoutBtn")
    if (logoutBtn) {
        logoutBtn.addEventListener("click", async (e) => {
            e.preventDefault()
            try {
                const response = await fetch("/api/logout", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin"
                })
                const data = await response.json()
                if (response.ok) {
                    window.location.href = "/"
                } else {
                    alert("Logout failed. Please try again.")
                }
            } catch (error) {
                console.error("Logout error:", error)
                alert("Network error. Please try again.")
            }
        })
    }
}

/**
 * Copy to clipboard fallback (kept for safety)
 */
function copyToClipboard(elementId) {
    const textElement = document.getElementById(elementId)
    if (!textElement) return

    let textToCopy = textElement.textContent
    if (elementId === "hashtags") {
        textToCopy = [...document.querySelectorAll("#hashtags span")].map((span) => span.textContent).join(" ")
    }

    navigator.clipboard.writeText(textToCopy).then(() => {
        // Trigger flash effect on parent .copy-box (subtle visual feedback)
        const copyBox = textElement.closest(".copy-box")
        if (copyBox) {
            copyBox.classList.remove("copy-flash")
            void copyBox.offsetWidth // reflow to restart animation
            copyBox.classList.add("copy-flash")
            setTimeout(() => copyBox.classList.remove("copy-flash"), 800)
        }
    }).catch((err) => {
        console.error("Copy failed:", err)
        showNotification("Failed to copy text", "error")
    })
}

/**
 * Initialize UI elements and animations
 */
function initializeUI() {
    document.querySelectorAll('[data-animate="true"]').forEach((element) => {
        element.classList.add("animate-in")
        if (element.hasAttribute("data-stagger")) {
            const children = element.children
            Array.from(children).forEach((child, index) => {
                child.style.animationDelay = `${index * 0.1}s`
                child.classList.add("animate-in")
            })
        }
    })

    const featureCards = document.querySelectorAll(".feature-card, .testimonial-card, .kpi-card")
    featureCards.forEach((card) => {
        card.addEventListener("mouseenter", () => card.classList.add("card-active"))
        card.addEventListener("mouseleave", () => card.classList.remove("card-active"))
    })

    const resultContainer = document.getElementById("result")
    if (resultContainer) {
        resultContainer.style.display = "none"
    }

    const heroSection = document.getElementById("hero")
    if (heroSection) {
        createParticleBackground(heroSection)
    }
}

/**
 * Create floating particle background effect
 */
function createParticleBackground(container) {
    const particleCount = 20
    const colors = ["rgba(0, 168, 255, 0.2)", "rgba(156, 39, 176, 0.2)", "rgba(0, 255, 204, 0.2)"]
    const particleContainer = document.createElement("div")
    particleContainer.className = "particle-container"
    particleContainer.style.cssText = "position:absolute;top:0;left:0;width:100%;height:100%;overflow:hidden;z-index:0;pointer-events:none;"
    container.style.position = "relative"
    container.insertBefore(particleContainer, container.firstChild)

    for (let i = 0; i < particleCount; i++) {
        const particle = document.createElement("div")
        const size = Math.floor(Math.random() * 30) + 10
        const color = colors[Math.floor(Math.random() * colors.length)]
        particle.style.cssText = `
            position:absolute;width:${size}px;height:${size}px;border-radius:50%;
            background-color:${color};box-shadow:0 0 ${Math.random() * 2 + 1}px ${color};
            left:${Math.random() * 100}%;top:${Math.random() * 100}%;
            opacity:0;animation:float ${Math.random() * 15 + 15}s ease-in-out ${Math.random() * 10}s infinite;
        `
        particleContainer.appendChild(particle)
    }
}

/**
 * Setup form handling
 */
function setupFormHandling() {
    const uploadForm = document.getElementById("uploadForm")
    if (!uploadForm) return

    uploadForm.addEventListener("submit", async (e) => {
        e.preventDefault()

        const submitButton = uploadForm.querySelector('button[type="submit"]')
        if (submitButton) {
            submitButton.disabled = true
            submitButton.innerHTML = '<span class="loading-spinner"></span> Processing...'
        }

        const formData = new FormData(uploadForm)
        try {
            const response = await fetch("/caption", { method: "POST", body: formData })
            if (!response.ok) throw new Error("Failed to fetch data from server")

            const data = await response.json()
            const uploadedImage = document.getElementById("uploadedImage")
            const result = document.getElementById("result")
            const caption = document.getElementById("caption")
            const hashtags = document.getElementById("hashtags")

            const fileInput = document.querySelector("#uploadForm input[type='file']")
            if (fileInput && fileInput.files.length > 0) {
                uploadedImage.src = URL.createObjectURL(fileInput.files[0])
                uploadedImage.style.visibility = "visible"
                uploadedImage.classList.add("fade-in")
            }

            result.style.display = "block"
            result.classList.add("fade-in-up")

            // Clean ANSI escape codes from text (ESC[11D, ESC[K etc.)
            function stripAnsi(text) {
                return text.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '').replace(/\x1b/g, '').trim();
            }

            if (caption) {
                caption.textContent = stripAnsi(data.instagram_caption || "");
                caption.classList.add("fade-in")
            }

            if (hashtags && data.hashtags) {
                // Strip ANSI codes, remove quotes, clean hashtags
                let cleanedHashtags = stripAnsi(data.hashtags).replace(/["']/g, '').trim()
                const hashtagArray = cleanedHashtags.split(/\s+/)
                let hashtagHTML = ""
                hashtagArray.forEach((tag, index) => {
                    if (tag && tag.length > 1) {
                        // Ensure each tag starts with #
                        let cleanTag = tag.startsWith('#') ? tag : '#' + tag
                        hashtagHTML += `<span class='badge bg-secondary mx-1' style="animation-delay: ${index * 0.05}s">${cleanTag}</span>`
                    }
                })
                hashtags.innerHTML = hashtagHTML
                document.querySelectorAll("#hashtags span").forEach((span) => span.classList.add("fade-in"))
            }
        } catch (error) {
            showNotification("An error occurred while processing the image. Please try again.", "error")
            console.error(error)
        } finally {
            if (submitButton) {
                submitButton.disabled = false
                submitButton.innerHTML = "Generate Caption & Hashtags"
            }
        }
    })
}

/**
 * Setup scroll effects
 */
function setupScrollEffects() {
    const header = document.querySelector("header")
    if (header) {
        window.addEventListener("scroll", () => {
            header.classList.toggle("scrolled", window.scrollY > 50)
        })
    }

    document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
        anchor.addEventListener("click", function (e) {
            e.preventDefault()
            const targetId = this.getAttribute("href")
            if (targetId === "#") return
            const targetElement = document.querySelector(targetId)
            if (targetElement) {
                targetElement.scrollIntoView({ behavior: "smooth", block: "start" })
            }
        })
    })
}

/**
 * Setup interactive elements
 */
function setupInteractiveElements() {
    const getStartedBtn = document.querySelector('a[href="#demo"].btn-primary')
    const tryItBtn = document.querySelector('a[href="#demo"]:not(.btn-primary)')
    const resultContainer = document.getElementById("result")

    function showAndScroll() {
        if (resultContainer) {
            resultContainer.style.display = "block"
            resultContainer.classList.add("fade-in-up")
            resultContainer.scrollIntoView({ behavior: "smooth", block: "start" })
        }
        const demoSection = document.getElementById("demo")
        if (demoSection) {
            demoSection.classList.add("highlight-section")
            setTimeout(() => demoSection.classList.remove("highlight-section"), 1000)
        }
    }

    if (getStartedBtn) getStartedBtn.addEventListener("click", (e) => { e.preventDefault(); showAndScroll() })
    if (tryItBtn) tryItBtn.addEventListener("click", (e) => { e.preventDefault(); showAndScroll() })
}

/**
 * Setup copy functionality
 */
function setupCopyFunctionality() {
    const copyButtons = document.querySelectorAll(".copy-btn")
    copyButtons.forEach((button) => {
        button.addEventListener("click", function () {
            const targetId = this.getAttribute("data-target")
            const textElement = document.getElementById(targetId)
            if (!textElement) return

            let textToCopy = textElement.textContent
            if (targetId === "hashtags") {
                textToCopy = [...document.querySelectorAll("#hashtags span")].map((span) => span.textContent).join(" ")
            }

            navigator.clipboard.writeText(textToCopy).then(() => {
                this.innerHTML = '<span class="check-icon">✓</span> Copied!'
                this.classList.add("copy-success")
                setTimeout(() => {
                    this.innerHTML = "Copy"
                    this.classList.remove("copy-success")
                }, 2000)
                // Flash/glow effect on the parent .copy-box (subtle feedback)
                const copyBox = textElement.closest(".copy-box")
                if (copyBox) {
                    copyBox.classList.remove("copy-flash")
                    void copyBox.offsetWidth
                    copyBox.classList.add("copy-flash")
                    setTimeout(() => copyBox.classList.remove("copy-flash"), 800)
                }
            }).catch((err) => {
                console.error("Copy failed:", err)
                showNotification("Failed to copy text", "error")
            })
        })
    })
}

/**
 * Setup image upload preview
 */
function setupImageUpload() {
    const imageUpload = document.getElementById("imageUpload")
    const uploadedImage = document.getElementById("uploadedImage")
    if (!imageUpload || !uploadedImage) return

    imageUpload.addEventListener("change", function () {
        if (this.files && this.files[0]) {
            const reader = new FileReader()
            reader.onload = (e) => {
                uploadedImage.src = e.target.result
                uploadedImage.style.visibility = "visible"
                uploadedImage.classList.add("fade-in")
            }
            reader.readAsDataURL(this.files[0])
        }
    })
}

/**
 * Show notification (only used for errors now)
 */
function showNotification(message, type = "info") {
    let notificationContainer = document.getElementById("notification-container")
    if (!notificationContainer) {
        notificationContainer = document.createElement("div")
        notificationContainer.id = "notification-container"
        notificationContainer.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:9999;"
        document.body.appendChild(notificationContainer)
    }

    const notification = document.createElement("div")
    const bgColor = type === "error" ? "rgba(220, 53, 69, 0.9)" : type === "success" ? "rgba(40, 167, 69, 0.9)" : "rgba(0, 168, 255, 0.9)"
    notification.style.cssText = `
        background:${bgColor};color:#fff;padding:12px 20px;border-radius:8px;margin-top:10px;
        box-shadow:0 4px 12px rgba(0,0,0,0.15);display:flex;justify-content:space-between;
        align-items:center;backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,0.1);
        transform:translateX(120%);transition:transform 0.3s ease;
    `
    notification.innerHTML = `<span>${message}</span><button style="background:none;border:none;color:#fff;font-size:20px;cursor:pointer;margin-left:10px;" onclick="this.parentElement.style.transform='translateX(120%)';setTimeout(()=>this.parentElement.remove(),300)">&times;</button>`
    notificationContainer.appendChild(notification)

    setTimeout(() => { notification.style.transform = "translateX(0)" }, 10)
    setTimeout(() => {
        notification.style.transform = "translateX(120%)"
        setTimeout(() => notification.remove(), 300)
    }, 5000)
}

// Add dynamic styles
(function addDynamicStyles() {
    const style = document.createElement("style")
    style.textContent = `
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes fadeInUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes float { 0% { transform: translateY(0) rotate(0deg); opacity: 0; } 10% { opacity: 0.5; } 50% { transform: translateY(-20px) rotate(5deg); opacity: 0.8; } 90% { opacity: 0.5; } 100% { transform: translateY(0) rotate(0deg); opacity: 0; } }
        @keyframes spin { to { transform: rotate(360deg); } }
        .fade-in { animation: fadeIn 0.6s ease forwards; }
        .fade-in-up { animation: fadeInUp 0.8s ease forwards; }
        .animate-in { opacity: 0; animation: fadeInUp 0.8s ease forwards; }
        .loading-spinner { display: inline-block; width: 20px; height: 20px; border: 3px solid rgba(255,255,255,0.3); border-radius: 50%; border-top-color: #fff; animation: spin 1s ease-in-out infinite; margin-right: 8px; }
        .copy-success { background: linear-gradient(45deg, #28a745, #20c997) !important; }
        .check-icon { display: inline-block; margin-right: 5px; }
        .highlight-section { position: relative; }
        .highlight-section::after { content: ''; position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: radial-gradient(circle at center, rgba(0,168,255,0.2), transparent 70%); pointer-events: none; animation: fadeIn 0.3s ease forwards, fadeOut 0.5s ease 0.5s forwards; }
        @keyframes fadeOut { from { opacity: 1; } to { opacity: 0; } }
        @keyframes copyFlash { 0% { box-shadow: 0 0 0 rgba(0, 255, 204, 0); } 50% { box-shadow: 0 0 25px rgba(0, 255, 204, 0.6), 0 0 50px rgba(0, 168, 255, 0.3); border-color: rgba(0, 255, 204, 0.5); } 100% { box-shadow: 0 0 0 rgba(0, 255, 204, 0); } }
        .copy-flash { animation: copyFlash 0.8s ease !important; }
    `
    document.head.appendChild(style)
})()
