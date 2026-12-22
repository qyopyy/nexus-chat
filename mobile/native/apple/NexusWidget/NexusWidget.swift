import WidgetKit
import SwiftUI

// NexusWidget — home-screen widget showing the newest chats + unread counts.
// It renders ONLY the snapshot the app last published into the App Group container
// (see NexusWidgetPlugin). No network, no sign-in, no invented data: with no
// snapshot it shows a "Open Nexus" placeholder.

private let appGroup = "group.hu.qyopy.nexus"
private let snapshotKey = "nexus.widgetSnapshot"

struct WidgetChat: Codable {
    let id: String
    let title: String
    let preview: String
    let unread: Int
    let at: String?
}

struct Snapshot: Codable {
    let version: Int
    let at: Double
    let totalUnread: Int
    let chats: [WidgetChat]
}

struct Entry: TimelineEntry {
    let date: Date
    let snapshot: Snapshot?
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry {
        Entry(date: Date(), snapshot: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: Date(), snapshot: load()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        // The app reloads timelines explicitly on every new snapshot; the hourly
        // refresh is just a backstop so a stale day never lingers forever.
        let entry = Entry(date: Date(), snapshot: load())
        let next = Calendar.current.date(byAdding: .hour, value: 1, to: Date()) ?? Date()
        completion(Timeline(entries: [entry], policy: .after(next)))
    }

    private func load() -> Snapshot? {
        guard
            let json = UserDefaults(suiteName: appGroup)?.string(forKey: snapshotKey),
            let data = json.data(using: .utf8)
        else { return nil }
        return try? JSONDecoder().decode(Snapshot.self, from: data)
    }
}

struct NexusWidgetView: View {
    var entry: Entry

    var body: some View {
        if let snap = entry.snapshot, !snap.chats.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text("Nexus")
                        .font(.caption).bold()
                    Spacer()
                    if snap.totalUnread > 0 {
                        Text("\(snap.totalUnread)")
                            .font(.caption2).bold()
                            .padding(.horizontal, 6).padding(.vertical, 2)
                            .background(Color(red: 0.16, green: 0.67, blue: 0.93))
                            .foregroundColor(.white)
                            .clipShape(Capsule())
                    }
                }
                ForEach(snap.chats.prefix(4), id: \.id) { chat in
                    HStack(spacing: 6) {
                        VStack(alignment: .leading, spacing: 0) {
                            Text(chat.title).font(.caption).bold().lineLimit(1)
                            if !chat.preview.isEmpty {
                                Text(chat.preview).font(.caption2).foregroundColor(.secondary).lineLimit(1)
                            }
                        }
                        Spacer()
                        if chat.unread > 0 {
                            Text("\(chat.unread)")
                                .font(.caption2).bold()
                                .padding(.horizontal, 5).padding(.vertical, 1)
                                .background(Color(red: 0.16, green: 0.67, blue: 0.93))
                                .foregroundColor(.white)
                                .clipShape(Capsule())
                        }
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(10)
        } else {
            VStack(spacing: 4) {
                Text("Nexus").font(.headline)
                Text("Open Nexus to load your chats here.")
                    .font(.caption2).foregroundColor(.secondary)
                    .multilineTextAlignment(.center)
            }
            .padding(10)
        }
    }
}

@main
struct NexusWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NexusWidget", provider: Provider()) { entry in
            NexusWidgetView(entry: entry)
        }
        .configurationDisplayName("Nexus Chats")
        .description("Your newest chats and unread counts.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
