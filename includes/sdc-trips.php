<?php
/**
 * Carpe Diem – trip calendars (6.13)
 *
 * [trip_calendar trip="chile-grand-tour" start="2027-01-10" end="2027-02-02" public="yes"]
 *
 * A travel journal on its own page: every day can hold an album (photos, YouTube
 * videos) and a story – nothing else. One shortcode = one trip, so the same plugin
 * serves any number of trips.
 *
 * Kept apart from the private calendar on purpose: its own table, its own nonce and
 * its own endpoint. Nothing here reads the private calendar's data. Only the owner
 * can write; visitors can read only where the shortcode says public="yes".
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class SDC_Trips {

	const SHORTCODE = 'trip_calendar';

	/** @var SimpleDailyCalendar */
	private $calendar;
	private $table;

	public function __construct( $calendar ) {
		global $wpdb;
		$this->calendar = $calendar;
		$this->table    = $wpdb->prefix . 'daily_calendar_trips';

		add_shortcode( self::SHORTCODE, array( $this, 'render_shortcode' ) );
		add_action( 'template_redirect', array( $this, 'maybe_no_cache' ) );
		add_action( 'wp_enqueue_scripts', array( $this, 'maybe_enqueue_assets' ) );
		// No "nopriv" version: visitors get their data in the page and never call this.
		add_action( 'wp_ajax_sdc_trip_save', array( $this, 'ajax_save' ) );
	}

	public function table_name() {
		return $this->table;
	}

	public function create_table_sql( $charset_collate ) {
		return "CREATE TABLE $this->table (
			id mediumint(9) NOT NULL AUTO_INCREMENT,
			trip VARCHAR(100) NOT NULL,
			event_date DATE NOT NULL,
			title VARCHAR(255) DEFAULT '',
			photos LONGTEXT,
			story LONGTEXT,
			PRIMARY KEY  (id),
			UNIQUE KEY trip_date (trip,event_date)
		) $charset_collate;";
	}

	private function is_date( $d ) {
		return is_string( $d ) && preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/', $d, $m ) && checkdate( (int) $m[2], (int) $m[3], (int) $m[1] );
	}

	/** Every filled-in day of one trip, oldest first. */
	private function get_days( $trip ) {
		global $wpdb;
		$rows = $wpdb->get_results( $wpdb->prepare(
			"SELECT event_date, title, photos, story FROM $this->table WHERE trip = %s ORDER BY event_date",
			$trip
		), ARRAY_A );
		$days = array();
		foreach ( (array) $rows as $row ) {
			$days[] = array(
				'date'   => $row['event_date'],
				'title'  => (string) $row['title'],
				'photos' => $this->calendar->photos_for_row( $row ),
				'story'  => (string) $row['story'],
			);
		}
		return $days;
	}

	// ---------- page ----------

	private function page_has_shortcode() {
		global $post;
		return is_singular() && is_a( $post, 'WP_Post' ) && has_shortcode( $post->post_content, self::SHORTCODE );
	}

	/** The owner's copy of the page carries the editor and possibly a private trip: never cache it. */
	public function maybe_no_cache() {
		if ( $this->page_has_shortcode() && $this->calendar->can_use_calendar() ) {
			if ( ! defined( 'DONOTCACHEPAGE' ) ) define( 'DONOTCACHEPAGE', true );
			nocache_headers();
		}
	}

	/** Loads the styles in the page head when the shortcode is in the page text (no unstyled flash). */
	public function maybe_enqueue_assets() {
		if ( $this->page_has_shortcode() ) $this->enqueue_assets();
	}

	private function enqueue_assets() {
		$base = plugins_url( '/', dirname( __DIR__ ) . '/simple-daily-calendar.php' );
		$v    = SimpleDailyCalendar::VERSION;
		$js   = array( 'fullcalendar-js', 'sdc-album' );
		$css  = array( 'sdc-fonts' );

		wp_enqueue_script( 'fullcalendar-js', 'https://cdn.jsdelivr.net/npm/fullcalendar@6.1.10/index.global.min.js', array( 'jquery' ), '6.1.10', true );
		wp_enqueue_script( 'sdc-album', $base . 'assets/sdc-album.js', array(), $v, true );
		wp_enqueue_style( 'sdc-fonts', 'https://fonts.googleapis.com/css2?family=Oswald:wght@300;400;500&display=swap', array(), null );

		if ( $this->calendar->can_use_calendar() ) { // the editor is not sent to visitors
			wp_enqueue_media();
			wp_enqueue_style( 'sdc-quill', $base . 'assets/vendor/quill/quill.snow.css', array(), '2.0.3' );
			wp_enqueue_script( 'sdc-quill', $base . 'assets/vendor/quill/quill.js', array(), '2.0.3', true );
			wp_enqueue_script( 'sdc-editor', $base . 'assets/sdc-editor.js', array( 'sdc-quill' ), $v, true );
			$js[]  = 'sdc-editor';
			$css[] = 'sdc-quill';
		}
		wp_enqueue_style( 'sdc-style', $base . 'assets/sdc-style.css', $css, $v );
		wp_enqueue_style( 'sdc-trip', $base . 'assets/sdc-trip.css', array( 'sdc-style' ), $v );
		wp_enqueue_script( 'sdc-trip', $base . 'assets/sdc-trip.js', $js, $v, true );
	}

	public function render_shortcode( $atts ) {
		$atts = shortcode_atts( array( 'trip' => '', 'start' => '', 'end' => '', 'public' => 'no' ), $atts, self::SHORTCODE );

		$trip     = substr( sanitize_title( $atts['trip'] ), 0, 100 );
		$can_edit = $this->calendar->can_use_calendar();
		$public   = in_array( strtolower( trim( $atts['public'] ) ), array( 'yes', '1', 'true' ), true );

		if ( ! $public && ! $can_edit ) {
			return '<p class="sdc-trip-closed">This travel journal isn’t open to visitors yet.</p>';
		}
		if ( $trip === '' ) {
			return $can_edit ? '<p>Give this calendar a trip name, for example <code>[trip_calendar trip="chile-grand-tour"]</code>.</p>' : '';
		}

		$this->enqueue_assets(); // also covers page builders, where the text check above finds nothing

		$config = array(
			'trip'     => $trip,
			'start'    => $this->is_date( $atts['start'] ) ? $atts['start'] : '',
			'end'      => $this->is_date( $atts['end'] ) ? $atts['end'] : '',
			'can_edit' => $can_edit,
			'days'     => $this->get_days( $trip ),
		);
		if ( $can_edit ) {
			$config['ajax_url'] = admin_url( 'admin-ajax.php' );
			$config['nonce']    = wp_create_nonce( 'sdc_trip' );
		}
		// The JSON_HEX flags leave no < > & ' or quoted " inside values, so esc_attr cannot alter the text.
		$json = wp_json_encode( $config, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT );

		$note = ( $can_edit && ! $public )
			? '<p class="sdc-trip-note">🔒 Only you can see this calendar. Add <code>public="yes"</code> to the shortcode when it’s ready for visitors.</p>'
			: '';
		return '<div class="sdc-trip" data-trip="' . esc_attr( $json ) . '">' . $note . '<div class="sdc-trip-calendar"></div></div>';
	}

	// ---------- saving ----------

	public function ajax_save() {
		check_ajax_referer( 'sdc_trip', 'security' );
		if ( ! $this->calendar->can_use_calendar() ) wp_send_json_error( 'Permission denied.', 403 );
		global $wpdb;

		$trip = isset( $_POST['trip'] ) ? substr( sanitize_title( wp_unslash( $_POST['trip'] ) ), 0, 100 ) : '';
		$date = isset( $_POST['date'] ) ? wp_unslash( $_POST['date'] ) : '';
		if ( $trip === '' || ! $this->is_date( $date ) ) wp_send_json_error( 'Missing trip or date.', 400 );
		if ( ! isset( $_POST['photos'], $_POST['story'], $_POST['title'] ) ) wp_send_json_error( 'Incomplete data – nothing was saved.', 400 );

		$photos = $this->calendar->clean_photos( wp_unslash( $_POST['photos'] ) );
		$story  = trim( wp_kses_post( wp_unslash( $_POST['story'] ) ) );
		$title  = mb_substr( sanitize_text_field( wp_unslash( $_POST['title'] ) ), 0, 255 );

		if ( empty( $photos ) && $story === '' && $title === '' ) {
			$done = $wpdb->delete( $this->table, array( 'trip' => $trip, 'event_date' => $date ) );
		} else {
			$done = $wpdb->query( $wpdb->prepare(
				"INSERT INTO $this->table (trip, event_date, title, photos, story) VALUES (%s, %s, %s, %s, %s)
				 ON DUPLICATE KEY UPDATE title = VALUES(title), photos = VALUES(photos), story = VALUES(story)",
				$trip, $date, $title, empty( $photos ) ? '' : wp_json_encode( $photos ), $story
			) );
		}
		if ( $done === false ) wp_send_json_error( 'The database refused to save this day.', 500 );

		wp_send_json_success( array( 'days' => $this->get_days( $trip ) ) );
	}
}
