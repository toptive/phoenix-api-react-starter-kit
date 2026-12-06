defmodule StarterKitWeb.RobotsController do
  @moduledoc """
  robots.txt. Public pages are indexable; the app, admin and API are not. Search and
  AI-answer crawlers get their own groups (a named group replaces `*` for that bot).
  AI-training crawlers are allowed only when listed in
  `config :starter_kit, :allowed_training_bots`. While the indexing lock is on
  (`Plugs.SiteIndexing`), everything is disallowed.

  `@render` lists the read-only GET endpoints a public page (home, `/es`, `/legal/terms`)
  calls while it renders. Crawlers such as Googlebot obey robots.txt for subresources, so
  each one gets an `Allow:` line; the longest matching rule wins over `Disallow: /api`.
  A new API call on a public page goes in that list (never a write endpoint).
  """
  use StarterKitWeb, :controller

  alias StarterKitWeb.Plugs.SiteIndexing

  @search ~w(Googlebot Bingbot OAI-SearchBot ChatGPT-User Claude-SearchBot Claude-User PerplexityBot Perplexity-User)
  @training ~w(GPTBot ClaudeBot Google-Extended CCBot)
  @render ~w(/api/v1/bootstrap /api/v1/locales/ /api/v1/legal-pages/)
  @private ~w(/admin /api /dashboard /onboarding /settings /session /registration /magic-links /invitations /auth /email-subscriptions /sudo/new /session/check-your-email /errors/403 /errors/404 /errors/500)

  def show(conn, _params) do
    body =
      if(SiteIndexing.enabled?(), do: indexed(), else: "User-agent: *\nDisallow: /\n") <>
        "\nSitemap: #{StarterKitWeb.SEO.url("/sitemap.xml")}\n"

    conn |> skip_authorization() |> put_resp_content_type("text/plain") |> send_resp(200, body)
  end

  defp indexed do
    allowed_training = Application.get_env(:starter_kit, :allowed_training_bots, @training)

    groups =
      Enum.map(["*" | @search], &group(&1, true)) ++
        Enum.map(@training, &group(&1, &1 in allowed_training))

    Enum.join(groups, "\n")
  end

  defp group(agent, true) do
    "User-agent: #{agent}\nAllow: /\n" <>
      Enum.map_join(@render, "", &"Allow: #{&1}\n") <>
      Enum.map_join(@private, "", &"Disallow: #{&1}\n")
  end

  defp group(agent, false), do: "User-agent: #{agent}\nDisallow: /\n"
end
