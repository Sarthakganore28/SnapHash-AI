// Initialize Babylon.js Canvas
document.addEventListener("DOMContentLoaded", function() {
    initBabylonCanvas();
    initAuthForms();
});

function initBabylonCanvas() {
    // Get canvas
    const canvas = document.getElementById("renderCanvas");
    const engine = new BABYLON.Engine(canvas, true);
    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0, 0, 0, 1); // Black background

    // Camera (no controls, just for rendering)
    const camera = new BABYLON.FreeCamera("camera", new BABYLON.Vector3(0, 0, -5), scene);
    camera.setTarget(BABYLON.Vector3.Zero());

    // Particle system (square particles)
    const particleSystem = new BABYLON.ParticleSystem("particles", 500, scene);
    particleSystem.particleTexture = new BABYLON.Texture("https://www.babylonjs-playground.com/textures/square.png", scene);
    particleSystem.emitter = new BABYLON.Vector3(0, 0, 0); // Center of the screen

    // Square particle settings
    particleSystem.minEmitBox = new BABYLON.Vector3(-3, -2, -3);
    particleSystem.maxEmitBox = new BABYLON.Vector3(3, 2, 3);
    particleSystem.color1 = new BABYLON.Color4(0, 1, 1, 1); // Cyan glow
    particleSystem.color2 = new BABYLON.Color4(0.1, 0.5, 1, 1); // Blue glow
    particleSystem.minSize = 0.2;
    particleSystem.maxSize = 0.8; // Small squares
    particleSystem.minLifeTime = 2;
    particleSystem.maxLifeTime = 5;
    particleSystem.emitRate = 200;

    // Slower movement settings
    particleSystem.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
    particleSystem.direction1 = new BABYLON.Vector3(-0.5, 0.5, -0.5);
    particleSystem.direction2 = new BABYLON.Vector3(0.5, -0.5, 0.5);
    particleSystem.minEmitPower = 0.2;  // Slower speed
    particleSystem.maxEmitPower = 0.6;  // Slower speed
    particleSystem.updateSpeed = 0.005; // Slower animation

    particleSystem.start();

    // Handle window resize
    window.addEventListener("resize", function() {
        engine.resize();
    });

    // Render loop
    engine.runRenderLoop(() => {
        scene.render();
    });
}

function initAuthForms() {
    // Tab switching
    const loginTab = document.getElementById("loginTab");
    const signupTab = document.getElementById("signupTab");
    const loginForm = document.getElementById("loginForm");
    const signupForm = document.getElementById("signupForm");
    const successMessage = document.getElementById("successMessage");

    loginTab.addEventListener("click", function() {
        loginTab.classList.add("active");
        signupTab.classList.remove("active");
        loginForm.classList.add("active");
        signupForm.classList.remove("active");
        successMessage.style.display = "none";
    });

    signupTab.addEventListener("click", function() {
        signupTab.classList.add("active");
        loginTab.classList.remove("active");
        signupForm.classList.add("active");
        loginForm.classList.remove("active");
        successMessage.style.display = "none";
    });

    // Password visibility toggle
    const togglePasswordButtons = document.querySelectorAll(".toggle-password");
    togglePasswordButtons.forEach(button => {
        button.addEventListener("click", function() {
            const input = this.previousElementSibling;
            if (input.type === "password") {
                input.type = "text";
                this.classList.remove("fa-eye-slash");
                this.classList.add("fa-eye");
            } else {
                input.type = "password";
                this.classList.remove("fa-eye");
                this.classList.add("fa-eye-slash");
            }
        });
    });

    // Password strength meter
    const signupPassword = document.getElementById("signupPassword");
    const strengthBar = document.getElementById("strengthBar");
    const strengthText = document.getElementById("strengthText");

    signupPassword.addEventListener("input", function() {
        const password = this.value;
        const strength = checkPasswordStrength(password);
        
        // Update strength bar
        strengthBar.style.width = strength.score * 25 + "%";
        
        // Update color based on strength
        if (strength.score === 0) {
            strengthBar.style.backgroundColor = "#ff6b6b";
        } else if (strength.score === 1) {
            strengthBar.style.backgroundColor = "#ffa502";
        } else if (strength.score === 2) {
            strengthBar.style.backgroundColor = "#ffdd59";
        } else if (strength.score === 3) {
            strengthBar.style.backgroundColor = "#1dd1a1";
        } else {
            strengthBar.style.backgroundColor = "#00d2d3";
        }
        
        // Update text
        strengthText.textContent = strength.message;
    });

    // ============================================================
    // ✅ LOGIN - Makes real API call to backend
    // ============================================================
    const loginError = document.getElementById("loginError");
    
    loginForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        
        const email = document.getElementById("email").value;
        const password = document.getElementById("password").value;
        const btnText = this.querySelector(".btn-text");
        const spinner = this.querySelector(".spinner");
        
        // Show loading state
        btnText.textContent = "Signing in...";
        spinner.classList.remove("hidden");
        loginError.textContent = "";
        
        try {
            const response = await fetch("/api/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password })
            });

            const data = await response.json();

            if (response.ok) {
                // ✅ Success - redirect to home page
                showSuccessMessage("Login successful! Redirecting to dashboard...");
                setTimeout(() => {
                    window.location.href = "/home";
                }, 2000);
            } else {
                // ❌ Error - show error message
                loginError.textContent = data.error || "Invalid email or password. Please try again.";
                btnText.textContent = "Sign In";
                spinner.classList.add("hidden");
            }
        } catch (error) {
            loginError.textContent = "Network error. Please check your connection.";
            btnText.textContent = "Sign In";
            spinner.classList.add("hidden");
            console.error("Login error:", error);
        }
    });

    // ============================================================
    // ✅ SIGNUP - Makes real API call to backend
    // ============================================================
    const signupError = document.getElementById("signupError");
    
    signupForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        
        const fullName = document.getElementById("fullName").value;
        const email = document.getElementById("signupEmail").value;
        const password = document.getElementById("signupPassword").value;
        const confirmPassword = document.getElementById("confirmPassword").value;
        const btnText = this.querySelector(".btn-text");
        const spinner = this.querySelector(".spinner");
        
        // Validate passwords match
        if (password !== confirmPassword) {
            signupError.textContent = "Passwords do not match";
            return;
        }
        
        // Validate password strength
        const strength = checkPasswordStrength(password);
        if (strength.score < 2) {
            signupError.textContent = "Please choose a stronger password";
            return;
        }
        
        // Show loading state
        btnText.textContent = "Creating account...";
        spinner.classList.remove("hidden");
        signupError.textContent = "";
        
        try {
            const response = await fetch("/api/signup", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ 
                    name: fullName, 
                    email: email, 
                    password: password 
                })
            });

            const data = await response.json();

            if (response.ok) {
                // ✅ Success - show success message
                showSuccessMessage("Your account has been created successfully!");
                
                // Reset form
                signupForm.reset();
                btnText.textContent = "Create Account";
                spinner.classList.add("hidden");
                
                // Add success button action - switch to login tab
                document.getElementById("successButton").addEventListener("click", function() {
                    loginTab.click();
                });
            } else {
                // ❌ Error - show error message
                signupError.textContent = data.error || "Failed to create account. Please try again.";
                btnText.textContent = "Create Account";
                spinner.classList.add("hidden");
            }
        } catch (error) {
            signupError.textContent = "Network error. Please check your connection.";
            btnText.textContent = "Create Account";
            spinner.classList.add("hidden");
            console.error("Signup error:", error);
        }
    });
}

function checkPasswordStrength(password) {
    // Empty password
    if (!password) {
        return { score: 0, message: "Password strength" };
    }
    
    let score = 0;
    
    // Length check
    if (password.length >= 8) score++;
    if (password.length >= 12) score++;
    
    // Complexity checks
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    
    // Cap at 4
    score = Math.min(score, 4);
    
    // Return score and message
    const messages = [
        "Very weak",
        "Weak",
        "Fair",
        "Good",
        "Strong"
    ];
    
    return {
        score: score,
        message: messages[score]
    };
}

function showSuccessMessage(message) {
    const successMessage = document.getElementById("successMessage");
    const successText = document.getElementById("successText");
    const loginForm = document.getElementById("loginForm");
    const signupForm = document.getElementById("signupForm");
    
    // Update message
    successText.textContent = message;
    
    // Hide forms, show success
    loginForm.classList.remove("active");
    signupForm.classList.remove("active");
    successMessage.style.display = "flex";
}

