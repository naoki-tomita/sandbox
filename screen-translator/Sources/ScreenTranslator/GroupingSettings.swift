import Foundation
import TranslatorCore

/// 上下の行を別の段落 (翻訳の単位) に分ける条件の設定
enum GroupingSettings {
    static let isManualKey = "grouping.lineGap.isManual"
    static let multipleKey = "grouping.lineGap.multiple"

    static let defaultMultiple: Double = 1.0
    /// 設定画面で選べる範囲 (行と行のすき間 ÷ 文字の高さ)
    static let multipleRange: ClosedRange<Double> = 0.2...3.0

    static var lineGap: LineGapThreshold {
        let defaults = UserDefaults.standard
        guard defaults.bool(forKey: isManualKey) else { return .auto }
        let multiple = defaults.object(forKey: multipleKey) as? Double ?? defaultMultiple
        return .fontSizeMultiple(CGFloat(multiple))
    }
}
