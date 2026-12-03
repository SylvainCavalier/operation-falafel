# Be sure to restart your server when you modify this file.

# Application-wide Content Security Policy (replaces the secure_headers gem).
# See https://guides.rubyonrails.org/security.html#content-security-policy-header
#
# Strict by default: everything is same-origin. Whitelist third-party hosts
# explicitly per project (CDN, analytics, embeds) instead of loosening to :https.
Rails.application.configure do
  config.content_security_policy do |policy|
    policy.default_src     :self
    policy.font_src        :self, :data
    policy.img_src         :self, :data, :blob
    policy.object_src      :none
    policy.script_src      :self
    policy.style_src       :self
    policy.connect_src     :self
    policy.frame_src       :self
    policy.frame_ancestors :none
    policy.base_uri        :self
    policy.form_action     :self
    # policy.report_uri "/csp-violation-report-endpoint"
  end

  # Use nonces for inline <script>/<style> (Turbo picks them up from csp_meta_tag).
  # Random, stable for the session (Turbo Drive keeps the first page's nonce), and
  # never derived from the session id (which is blank until the session is loaded).
  config.content_security_policy_nonce_generator = ->(request) { request.session[:csp_nonce] ||= SecureRandom.base64(16) }
  config.content_security_policy_nonce_directives = %w[script-src style-src]

  # Set to true to only report violations (no enforcement) while tuning the policy.
  # config.content_security_policy_report_only = true
end
